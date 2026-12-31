export default function ActivityFeed({ logs, loading, onRefresh }) {
  return (
    <section className="panel" aria-label="Task activity audit feed">
      <div className="panel-header-row">
        <div>
          <h2 className="panel-title" style={{ marginBottom: 4 }}>
            Activity Audit Feed
          </h2>
          <p className="page-subtitle">
            Automatic event trail captured via DynamoDB Streams
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={onRefresh}
          disabled={loading}
        >
          {loading ? 'Loading...' : 'Refresh Feed'}
        </button>
      </div>

      {loading ? (
        <div className="empty-state" role="status">
          <h3>Loading activity...</h3>
        </div>
      ) : logs.length === 0 ? (
        <div className="empty-state">
          <h3>No activity recorded yet</h3>
          <p>Create, update, complete, or delete a task to see stream events here.</p>
        </div>
      ) : (
        <ul className="audit-list">
          {logs.map((entry) => (
            <li key={entry.auditId} className="audit-item">
              <div className="audit-item-main">
                <span className={`badge badge-audit-${entry.action}`}>
                  {entry.action}
                </span>
                <strong className="audit-title">{entry.title}</strong>
              </div>
              <div className="audit-meta">
                <span>Task ID: {entry.taskId}</span>
                <span>{new Date(entry.timestamp).toLocaleString()}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
