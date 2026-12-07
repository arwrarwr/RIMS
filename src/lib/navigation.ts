/** Sidebar links. Groups marked `ownerOnly` live under the `(owner)` route group. */
export const navigation = [
	{
		title: 'Counter',
		ownerOnly: false,
		links: [
			{ title: 'Billing', href: '/pos' },
			{ title: 'Bills & returns', href: '/bills' },
			{ title: 'Product lookup', href: '/lookup' }
		]
	},
	{
		title: 'Quality',
		ownerOnly: true,
		links: [
			{ title: 'Dashboard', href: '/dashboard' },
			{ title: 'Pareto chart', href: '/quality/pareto' },
			{ title: 'Control chart', href: '/quality/control-chart' },
			{ title: 'Issues & complaints', href: '/quality/issues' },
			{ title: 'Fishbone', href: '/quality/fishbone' },
			{ title: 'Corrective actions', href: '/quality/actions' },
			{ title: 'Supplier scorecards', href: '/quality/suppliers' },
			{ title: 'Audit log', href: '/quality/audit' }
		]
	},
	{
		title: 'Stock',
		ownerOnly: true,
		links: [
			{ title: 'Products', href: '/products' },
			{ title: 'Stock', href: '/stock' },
			{ title: 'Stock alerts', href: '/stock/alerts' },
			{ title: 'Stock counts', href: '/stock/counts' }
		]
	},
	{
		title: 'Purchasing',
		ownerOnly: true,
		links: [
			{ title: 'Purchase orders', href: '/purchase-orders' },
			{ title: 'Suppliers', href: '/suppliers' }
		]
	},
	{
		title: 'Business',
		ownerOnly: true,
		links: [
			{ title: 'Reports', href: '/reports' },
			{ title: 'Day closing', href: '/day-closing' },
			{ title: 'Users', href: '/users' },
			{ title: 'Settings', href: '/settings' }
		]
	}
];
