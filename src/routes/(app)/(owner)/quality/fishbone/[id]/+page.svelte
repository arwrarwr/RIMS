<script lang="ts">
	import { enhance } from '$app/forms';
	import FishboneDiagram from '#lib/components/charts/fishbone-diagram.svelte';
	import FormMessage from '#lib/components/form-message.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { toastSuccess } from '#lib/forms.ts';
	import { stageLabels } from '#lib/quality.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const message = $derived(form && 'message' in form ? form.message : undefined);
	const fishbone = $derived(data.fishbone);
</script>

<PageHeader title="Fishbone" description={fishbone.problem}>
	<Button href="/quality/fishbone" variant="outline">All fishbones</Button>
	<Button href="/quality/actions?fishbone={fishbone.id}#new">Create corrective action</Button>
</PageHeader>
<FormMessage {message} />

<Card.Root class="break-inside-avoid">
	<Card.Header>
		<Card.Title><h2>Cause and effect: {fishbone.problem}</h2></Card.Title>
	</Card.Header>
	<Card.Content>
		<FishboneDiagram problem={fishbone.problem} headings={fishbone.headings} />
	</Card.Content>
</Card.Root>

<Card.Root class="print:hidden">
	<Card.Header><Card.Title><h2>Causes</h2></Card.Title></Card.Header>
	<Card.Content class="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
		{#each fishbone.headings as { heading, causes } (heading)}
			<section class="flex flex-col gap-2">
				<h3 class="font-medium">{heading}</h3>
				<ul class="flex flex-col gap-1">
					{#each causes as cause (cause.id)}
						<li class="flex items-center justify-between gap-2">
							<span class="min-w-0 wrap-break-word">{cause.cause}</span>
							<form method="POST" action="?/remove" use:enhance={toastSuccess}>
								<input type="hidden" name="causeId" value={cause.id} />
								<Button type="submit" variant="ghost" size="sm">
									Remove<span class="sr-only"> {cause.cause}</span>
								</Button>
							</form>
						</li>
					{/each}
				</ul>
				<form method="POST" action="?/add" class="flex gap-2" use:enhance={toastSuccess}>
					<input type="hidden" name="heading" value={heading} />
					<Input name="cause" aria-label="New {heading} cause" autocomplete="off" required />
					<Button type="submit" variant="secondary">Add</Button>
				</form>
			</section>
		{/each}
	</Card.Content>
</Card.Root>

{#if fishbone.actions.length}
	<Card.Root>
		<Card.Header><Card.Title><h2>Corrective actions</h2></Card.Title></Card.Header>
		<Card.Content>
			<ul class="flex flex-col gap-2">
				{#each fishbone.actions as action (action.id)}
					<li class="flex flex-wrap items-center gap-2">
						<a href="/quality/actions/{action.id}" class="underline underline-offset-4">
							{action.title}
						</a>
						<Badge variant="secondary">{stageLabels[action.stage]}</Badge>
						{#if action.overdue}<Badge variant="destructive">Overdue</Badge>{/if}
					</li>
				{/each}
			</ul>
		</Card.Content>
	</Card.Root>
{/if}
