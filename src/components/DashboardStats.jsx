export default function DashboardStats({ stats, onSelectFilter }) {
  const cards = [
    { id: 'ALL', label: 'Total Tasks', value: stats.total, tone: 'total', hint: 'Show all tasks' },
    { id: 'COMPLETED', label: 'Completed Tasks', value: stats.completed, tone: 'completed', hint: 'Filter completed' },
    { id: 'PENDING', label: 'Pending Tasks', value: stats.pending, tone: 'pending', hint: 'Filter pending' },
    { id: 'HIGH_PRIORITY', label: 'High-Priority Tasks', value: stats.highPriority, tone: 'high', hint: 'Filter high priority' },
  ];

  return (
    <section className="stats-grid" aria-label="Task statistics">
      {cards.map((card) => (
        <button
          key={card.label}
          type="button"
          className={`stat-card ${card.tone}`}
          onClick={() => onSelectFilter?.(card.id)}
        >
          <div className="stat-label">{card.label}</div>
          <div className="stat-value">{card.value}</div>
          <div className="stat-hint">{card.hint}</div>
        </button>
      ))}
    </section>
  );
}
