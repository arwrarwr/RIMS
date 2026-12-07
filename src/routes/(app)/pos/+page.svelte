<script lang="ts">
	import XIcon from '@lucide/svelte/icons/x';
	import { tick } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import EmptyState from '#lib/components/empty-state.svelte';
	import FormMessage from '#lib/components/form-message.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Field from '#lib/components/ui/field/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import * as Table from '#lib/components/ui/table/index.ts';
	import {
		formatGst,
		formatPrice,
		formatQuantity,
		formatRupees,
		parseQuantity,
		quantityInput,
		unitLabel
	} from '#lib/money.ts';
	import { type PaymentMethod, paymentLabels } from '#lib/payments.ts';
	import type { Bill, TillProduct } from '#lib/server/domain/sales.ts';
	import Receipt from '../bills/receipt.svelte';
	import type { PageProps } from './$types';
	import CashDialog from './cash-dialog.svelte';
	import DiscountDialog from './discount-dialog.svelte';
	import GatewayDialog from './gateway-dialog.svelte';
	import { grossAmount, type Pay, postCheckout, type TillLine } from './till.ts';
	import WeightDialog from './weight-dialog.svelte';

	let { data }: PageProps = $props();

	const shortcuts: Record<string, PaymentMethod> = { F2: 'cash', F4: 'upi', F8: 'card' };

	let cart = $state<TillLine[]>([]);
	let phone = $state('');
	/** One key per cart. It changes only once the cart is billed or given up for a new bill. */
	let checkoutKey = crypto.randomUUID();
	let nextLineKey = 1;

	let scan = $state('');
	let scanBox = $state<HTMLInputElement | null>(null);
	/** Suggestions for the text in the scan box. */
	let search = $state.raw<{ text: string; results: TillProduct[] }>({ text: '', results: [] });
	let highlighted = $state(0);
	let notice = $state<string>();

	let weighing = $state.raw<TillProduct>();
	let discounting = $state.raw<TillLine>();
	let paying = $state<PaymentMethod>();
	/** The cart changed after it was billed, so it cannot be paid. */
	let changed = $state.raw<{ saleId: number; invoiceNumber: string; message?: string }>();
	let finished = $state.raw<{ bill: Bill; alreadyCompleted: boolean }>();

	const total = $derived(cart.reduce((sum, line) => sum + grossAmount(line) - line.discount, 0));
	const savings = $derived(cart.reduce((sum, line) => sum + line.discount, 0));
	const dialogOpen = $derived(!!weighing || !!discounting || !!paying);
	const suggestions = $derived(search.text === scan.trim() ? search.results : []);

	beforeNavigate((navigation) => {
		if (cart.length === 0) return;
		// Closing or reloading the tab shows the browser's own question.
		if (navigation.type === 'leave' || !confirm('Leave billing and lose this cart?')) {
			navigation.cancel();
		}
	});

	const focusScan = () => void tick().then(() => scanBox?.focus());
	const leaveOnEnter = (event: KeyboardEvent) => {
		if (event.key === 'Enter') scanBox?.focus();
	};

	// ---------- Finding and adding items ----------

	async function lookUp(text: string) {
		const response = await fetch(`/pos/search?q=${encodeURIComponent(text)}`);
		if (!response.ok) throw new Error(response.statusText);
		return (await response.json()) as { exact: TillProduct | null; results: TillProduct[] };
	}

	let suggestTimer: ReturnType<typeof setTimeout>;
	function suggest() {
		clearTimeout(suggestTimer);
		suggestTimer = setTimeout(() => void showSuggestions(scan.trim()), 200);
	}

	async function showSuggestions(text: string) {
		if (!text) return;
		const found = await lookUp(text).catch(() => null);
		if (found && scan.trim() === text) showResults(text, found.results);
	}

	function showResults(text: string, results: TillProduct[]) {
		search = { text, results };
		highlighted = 0;
	}

	/** Scans run one after another, so a fast scanner never loses or reorders items. */
	let scans: Promise<unknown> = Promise.resolve();
	function inTurn(work: () => Promise<unknown>) {
		scans = scans.then(work).catch(() => {
			notice = 'The last item was not added: no answer from the server. Scan it again.';
		});
	}

	function submitScan(event: SubmitEvent) {
		event.preventDefault();
		const text = scan.trim();
		if (!text) return;
		const chosen = suggestions[highlighted];
		clearScan();
		inTurn(async () => {
			if (chosen) return addProduct(chosen);
			const { exact, results } = await lookUp(text);
			const only = exact ?? (results.length === 1 ? results[0] : undefined);
			if (only) return addProduct(only);
			if (results.length === 0) {
				notice = `No product found for “${text}”.`;
			} else if (!scan) {
				scan = text;
				showResults(text, results);
			}
		});
	}

	function clearScan() {
		clearTimeout(suggestTimer);
		scan = '';
		showResults('', []);
		notice = undefined;
	}

	function scanKey(event: KeyboardEvent) {
		if (event.key === 'Escape') clearScan();
		const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
		if (!step || suggestions.length === 0) return;
		event.preventDefault();
		highlighted = (highlighted + step + suggestions.length) % suggestions.length;
	}

	/** Quantity of a product not yet in the cart. */
	const unclaimed = (product: TillProduct, except?: TillLine) =>
		cart
			.filter((line) => line.product.id === product.id && line.key !== except?.key)
			.reduce((left, line) => left - line.quantity, product.available);

	const stockNotice = (product: TillProduct) =>
		`Only ${formatQuantity(product.available, product.unit)} of ${product.name} in stock.`;

	async function addProduct(product: TillProduct) {
		if (product.problem) {
			notice = product.problem;
		} else if (unclaimed(product) <= 0) {
			notice = stockNotice(product);
		} else if (product.unit === 'weight') {
			weighing = product;
			await new Promise<void>((resolve) => (weighed = resolve));
		} else {
			const line = cart.find((l) => l.product.id === product.id);
			if (line) line.quantity += 1;
			else addLine(product, 1);
			finished = undefined;
		}
	}

	let weighed = () => {};
	function closeWeighing(grams?: number) {
		if (weighing && grams) addLine(weighing, grams);
		weighing = undefined;
		weighed();
		focusScan();
	}

	function addLine(product: TillProduct, quantity: number) {
		cart.push({ key: nextLineKey++, product, quantity, discount: 0, discountReason: '' });
		finished = undefined;
	}

	// ---------- Changing the cart ----------

	function changeQuantity(line: TillLine, input: HTMLInputElement) {
		const { product } = line;
		const quantity = parseQuantity(input.value, product.unit);
		notice = undefined;
		if (!quantity) notice = `Enter a valid quantity for ${product.name}, or remove the line.`;
		else if (quantity > unclaimed(product, line)) notice = stockNotice(product);
		else line.quantity = quantity;
		input.value = quantityInput(line.quantity, product.unit);
		if (line.discount > grossAmount(line)) {
			setDiscount(line, 0, '');
			notice = `The discount on ${product.name} was removed because the line is now smaller.`;
		}
	}

	function setDiscount(line: TillLine, discount: number, reason: string) {
		const target = cart.find((l) => l.key === line.key);
		if (target) Object.assign(target, { discount, discountReason: reason });
	}

	function remove(line: TillLine) {
		cart = cart.filter((l) => l.key !== line.key);
		focusScan();
	}

	// ---------- Payment ----------

	async function startPayment(method: PaymentMethod) {
		await scans;
		if (cart.length > 0 && !changed && !dialogOpen) paying = method;
	}

	const pay: Pay = async (step, payment, ownerPin) => {
		const reply = await postCheckout({
			step,
			checkoutKey,
			lines: cart.map(({ product, quantity, discount, discountReason }) => ({
				productId: product.id,
				quantity,
				discount,
				discountReason
			})),
			shownTotal: total,
			customerPhone: phone,
			ownerPin,
			payment
		});
		if (reply.bill) {
			finished = { bill: reply.bill, alreadyCompleted: !!reply.alreadyCompleted };
			startNewBill();
			closePayment();
		} else if (reply.billedAs) {
			changed = { ...reply.billedAs, message: reply.message };
			closePayment();
		}
		return reply;
	};

	function startNewBill() {
		cart = [];
		phone = '';
		notice = undefined;
		changed = undefined;
		checkoutKey = crypto.randomUUID();
		focusScan();
	}

	function closePayment() {
		paying = undefined;
		focusScan();
	}

	function windowKey(event: KeyboardEvent) {
		if (dialogOpen) return;
		const method = shortcuts[event.key];
		if (method) {
			event.preventDefault();
			void startPayment(method);
			return;
		}
		// Typing or scanning anywhere outside a field goes to the scan box.
		const typing = event.target instanceof Element && event.target.closest('input, textarea');
		const printable = event.key.length === 1 && event.key !== ' ';
		if (!typing && printable && !event.ctrlKey && !event.metaKey && !event.altKey) scanBox?.focus();
	}
</script>

<svelte:window onkeydown={windowKey} />

<div class="flex flex-col gap-6 print:hidden">
	<PageHeader title="Billing" />

	<div class="grid items-start gap-6 lg:grid-cols-[1fr_20rem]">
		<div class="flex min-w-0 flex-col gap-4">
			<form onsubmit={submitScan} class="relative">
				<Field.Field>
					<Field.FieldLabel for="scan">Scan a barcode, or type a name or SKU</Field.FieldLabel>
					<Input
						id="scan"
						class="h-11"
						autocomplete="off"
						autofocus
						role="combobox"
						aria-expanded={suggestions.length > 0}
						aria-controls="suggestions"
						aria-activedescendant={suggestions.length > 0 ? `suggestion-${highlighted}` : undefined}
						bind:ref={scanBox}
						bind:value={scan}
						oninput={suggest}
						onkeydown={scanKey}
					/>
				</Field.Field>
				<ul
					id="suggestions"
					role="listbox"
					aria-label="Products"
					hidden={suggestions.length === 0}
					class="absolute inset-x-0 top-full z-10 mt-1 max-h-96 overflow-y-auto rounded-lg border bg-popover p-1 shadow-md"
				>
					{#each suggestions as product, index (product.id)}
						<li
							id="suggestion-{index}"
							role="option"
							aria-selected={index === highlighted}
							class="flex cursor-pointer items-center justify-between gap-4 rounded-md px-3 py-2 text-sm hover:bg-muted aria-selected:bg-muted"
							onpointerdown={(event) => {
								// Keeps the focus in the scan box.
								event.preventDefault();
								clearScan();
								inTurn(() => addProduct(product));
							}}
						>
							<span class="min-w-0">
								<span class="font-medium">{product.name}</span>
								<span class="text-muted-foreground">{product.sku}</span>
							</span>
							<span class="flex shrink-0 items-center gap-3 tabular-nums">
								{#if product.problem}
									<Badge variant="destructive">Cannot be sold</Badge>
								{:else}
									<span class="text-muted-foreground">
										{formatQuantity(product.available, product.unit)}
									</span>
								{/if}
								{formatPrice(product.price, product.unit)}
							</span>
						</li>
					{/each}
				</ul>
			</form>

			<FormMessage message={notice} />

			<Card.Root>
				<Card.Content>
					<Table.Root>
						<Table.Header>
							<Table.Row>
								<Table.Head>Item</Table.Head>
								<Table.Head class="text-right">Price</Table.Head>
								<Table.Head>Quantity</Table.Head>
								<Table.Head class="text-right">Amount</Table.Head>
								<Table.Head><span class="sr-only">Actions</span></Table.Head>
							</Table.Row>
						</Table.Header>
						<Table.Body>
							{#each cart as line (line.key)}
								<Table.Row>
									<Table.Cell class="whitespace-normal">
										<p class="font-medium">{line.product.name}</p>
										<p class="text-xs text-muted-foreground">
											GST {formatGst(line.product.gstRate)} included
										</p>
									</Table.Cell>
									<Table.Cell class="text-right tabular-nums">
										{formatPrice(line.product.price, line.product.unit)}
									</Table.Cell>
									<Table.Cell>
										<div class="flex items-center gap-2">
											<Input
												class="w-20"
												inputmode="decimal"
												autocomplete="off"
												aria-label="Quantity of {line.product.name}"
												value={quantityInput(line.quantity, line.product.unit)}
												onchange={(event: Event & { currentTarget: HTMLInputElement }) =>
													changeQuantity(line, event.currentTarget)}
												onkeydown={leaveOnEnter}
											/>
											{unitLabel(line.product.unit)}
										</div>
									</Table.Cell>
									<Table.Cell class="text-right tabular-nums">
										<p>{formatRupees(grossAmount(line) - line.discount)}</p>
										{#if line.discount}
											<p class="text-xs text-muted-foreground">
												{formatRupees(line.discount)} off
											</p>
										{/if}
									</Table.Cell>
									<Table.Cell>
										<div class="flex justify-end gap-1">
											<Button variant="ghost" size="sm" onclick={() => (discounting = line)}>
												Discount
											</Button>
											<Button
												variant="ghost"
												size="icon-sm"
												aria-label="Remove {line.product.name}"
												onclick={() => remove(line)}
											>
												<XIcon />
											</Button>
										</div>
									</Table.Cell>
								</Table.Row>
							{:else}
								<Table.Row>
									<Table.Cell colspan={5} class="whitespace-normal">
										<EmptyState text="Scan the first item." />
									</Table.Cell>
								</Table.Row>
							{/each}
						</Table.Body>
					</Table.Root>
				</Card.Content>
			</Card.Root>
		</div>

		<div class="flex flex-col gap-4">
			{#if changed}
				<Card.Root>
					<Card.Header>
						<Card.Title><h2>Already billed as {changed.invoiceNumber}</h2></Card.Title>
						<Card.Description>
							Compare the items with that bill. Then start a new bill, which empties the cart, and
							scan only what is missing from it.
						</Card.Description>
					</Card.Header>
					<Card.Content class="flex flex-col gap-4">
						<FormMessage message={changed.message} />
						<Button variant="outline" href="/bills/{changed.saleId}" target="_blank">
							Open bill {changed.invoiceNumber}
						</Button>
						<Button onclick={startNewBill}>Start a new bill</Button>
					</Card.Content>
				</Card.Root>
			{/if}
			{#if finished}
				{@const { bill, alreadyCompleted } = finished}
				<Card.Root>
					<Card.Header>
						<Card.Title><h2>Bill {bill.invoiceNumber}</h2></Card.Title>
						<Card.Description role="status">
							{#if alreadyCompleted}
								This cart was already billed. Nothing was charged again. Check that the bill is
								right.
							{:else}
								{formatRupees(bill.total)} paid by {paymentLabels[bill.payment.method]}.
							{/if}
						</Card.Description>
					</Card.Header>
					<Card.Content class="flex flex-col gap-4">
						{#if alreadyCompleted}
							<p>{formatRupees(bill.total)} paid by {paymentLabels[bill.payment.method]}.</p>
						{/if}
						{#if bill.payment.tendered !== null}
							<p class="flex items-baseline justify-between">
								<span>Change due</span>
								<span class="text-3xl font-semibold tabular-nums">
									{formatRupees(bill.payment.tendered - bill.total)}
								</span>
							</p>
						{/if}
						<Button onclick={() => window.print()}>Print receipt (Ctrl+P)</Button>
						<Button variant="outline" href="/bills/{bill.id}">Open bill</Button>
					</Card.Content>
				</Card.Root>
			{/if}

			<Card.Root>
				<Card.Content class="flex flex-col gap-4">
					<div>
						<div class="flex flex-col gap-1 shelf-tag px-4 pt-3 pb-2">
							<p>Total, GST included</p>
							<p class="text-5xl tag-figure tabular-nums" data-testid="total">
								{formatRupees(total)}
							</p>
						</div>
						{#if savings}
							<p class="pt-2 text-sm text-muted-foreground">
								After {formatRupees(savings)} discount, which needs the Owner PIN
							</p>
						{/if}
					</div>
					<Field.Field>
						<Field.FieldLabel for="phone">Customer phone (optional)</Field.FieldLabel>
						<Input
							id="phone"
							type="tel"
							autocomplete="off"
							bind:value={phone}
							onkeydown={leaveOnEnter}
						/>
					</Field.Field>
					<div class="flex flex-col gap-2">
						{#each Object.entries(shortcuts) as [key, method] (key)}
							<Button
								size="lg"
								variant={method === 'cash' ? 'default' : 'outline'}
								disabled={cart.length === 0 || !!changed}
								onclick={() => startPayment(method)}
							>
								{paymentLabels[method]} ({key})
							</Button>
						{/each}
					</div>
				</Card.Content>
			</Card.Root>
		</div>
	</div>
</div>

{#if finished}
	<div class="hidden print:block"><Receipt bill={finished.bill} store={data.store} /></div>
{/if}

{#if weighing}
	<WeightDialog
		product={weighing}
		available={unclaimed(weighing)}
		onadd={closeWeighing}
		onclose={() => closeWeighing()}
	/>
{/if}
{#if discounting}
	<DiscountDialog
		line={discounting}
		onapply={(discount: number, reason: string) => {
			if (discounting) setDiscount(discounting, discount, reason);
			discounting = undefined;
			focusScan();
		}}
		onclose={() => {
			discounting = undefined;
			focusScan();
		}}
	/>
{/if}
{#if paying}
	{@const PayDialog = paying === 'cash' ? CashDialog : GatewayDialog}
	<PayDialog
		method={paying}
		{total}
		storeName={data.store.name}
		needsPin={savings > 0}
		{pay}
		onclose={closePayment}
	/>
{/if}
