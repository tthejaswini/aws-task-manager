export default function DashboardInsights({ tasks }) {
  const total = tasks.length || 1;
  const high = tasks.filter((t) => t.priority === 'HIGH').length;
  const medium = tasks.filter((t) => t.priority === 'MEDIUM').length;
  const low = tasks.filter((t) => t.priority === 'LOW').length;

  const today = new Date().toISOString().slice(0, 10);
  const overdue = tasks.filter(
    (t) => t.status !== 'COMPLETED' && t.dueDate && t.dueDate < today,
  ).length;
  const onTrack = tasks.filter(
    (t) => t.status !== 'COMPLETED' && (!t.dueDate || t.dueDate >= today),
  ).length;
  const completed = tasks.filter((t) => t.status === 'COMPLETED').length;

  const highPct = Math.round((high / total) * 100);
  const medPct = Math.round((medium / total) * 100);
  const lowPct = Math.round((low / total) * 100);

  return (
    <section className="insights-grid" aria-label="Dashboard insights">
      <div className="insight-card">
        <div className="insight-header">
          <span className="insight-title">Priority Mix</span>
          <span className="insight-sub">{tasks.length} tasks</span>
        </div>
        <div className="stacked-bar" role="img" aria-label="Priority distribution bar">
          {high > 0 && (
            <div className="bar-seg seg-high" style={{ width: `${highPct}%` }} />
          )}
          {medium > 0 && (
            <div className="bar-seg seg-medium" style={{ width: `${medPct}%` }} />
          )}
          {low > 0 && (
            <div className="bar-seg seg-low" style={{ width: `${lowPct}%` }} />
          )}
        </div>
        <div className="insight-legend">
          <span><i className="dot dot-high" /> High: {high}</span>
          <span><i className="dot dot-medium" /> Medium: {medium}</span>
          <span><i className="dot dot-low" /> Low: {low}</span>
        </div>
      </div>

      <div className="insight-card">
        <div className="insight-header">
          <span className="insight-title">Deadline Health</span>
          <span className="insight-sub">Live status</span>
        </div>
        <div className="health-pills">
          <span className="health-pill overdue">Overdue: {overdue}</span>
          <span className="health-pill ontrack">On Track: {onTrack}</span>
          <span className="health-pill done">Completed: {completed}</span>
        </div>
      </div>
    </section>
  );
}
