const ARCHITECTURE_NODES = [
  { id: 'frontend', title: 'React + Vite', subtitle: 'Amplify Hosting', tag: 'Client' },
  { id: 'apigw', title: 'API Gateway', subtitle: 'HTTP API v2 + CORS', tag: 'Edge' },
  { id: 'lambda', title: 'AWS Lambda', subtitle: '8 Node.js 22 Handlers', tag: 'Compute' },
  { id: 'dynamodb', title: 'DynamoDB + Streams', subtitle: 'Tasks + Audit Tables', tag: 'Database' },
  { id: 's3', title: 'Amazon S3', subtitle: 'Pre-Signed Attachments', tag: 'Storage' },
  { id: 'async', title: 'EventBridge + SNS + SQS', subtitle: 'Daily Alerts & DLQ', tag: 'Async' },
];

export default function SystemTelemetry({ events, onClear, isAwsConnected }) {
  const avgLatency =
    events.length > 0
      ? Math.round(events.reduce((sum, e) => sum + e.durationMs, 0) / events.length)
      : 0;
  const successRate =
    events.length > 0
      ? Math.round((events.filter((e) => e.ok).length / events.length) * 100)
      : 100;
  const latest = events[0];

  return (
    <div className="telemetry-stack">
      <section className="panel" aria-label="AWS Architecture Overview">
        <div className="panel-header-row">
          <div>
            <h2 className="panel-title" style={{ marginBottom: 4 }}>
              Serverless Architecture &amp; Live Telemetry
            </h2>
            <p className="page-subtitle">
              Real-time request latency, status codes, and active AWS service flow ({isAwsConnected ? 'Live AWS Mode' : 'Local Mock Mode'})
            </p>
          </div>
          <div className="telemetry-kpis">
            <span className="kpi-chip">Requests: {events.length}</span>
            <span className="kpi-chip">Avg Latency: {avgLatency} ms</span>
            <span className="kpi-chip success">Success: {successRate}%</span>
          </div>
        </div>

        <div className="arch-grid">
          {ARCHITECTURE_NODES.map((node) => {
            const isHighlighted =
              latest &&
              ((node.id === 's3' && latest.targetService.includes('S3')) ||
                (node.id === 'dynamodb' && latest.targetService.includes('DynamoDB')) ||
                (node.id === 'lambda' && latest.targetService.includes('Lambda')) ||
                node.id === 'frontend' ||
                node.id === 'apigw');

            return (
              <div
                key={node.id}
                className={`arch-node ${isHighlighted ? 'active' : ''}`}
              >
                <span className="arch-tag">{node.tag}</span>
                <div className="arch-title">{node.title}</div>
                <div className="arch-subtitle">{node.subtitle}</div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="panel" aria-label="API Request Log">
        <div className="panel-header-row">
          <h2 className="panel-title" style={{ marginBottom: 0 }}>
            Recent Request Trace ({events.length})
          </h2>
          <button type="button" className="btn btn-secondary" onClick={onClear}>
            Clear Trace
          </button>
        </div>

        {events.length === 0 ? (
          <div className="empty-state">
            <h3>No requests recorded yet</h3>
            <p>Interact with tasks to inspect live request latency and AWS service routing.</p>
          </div>
        ) : (
          <div className="telemetry-table-wrap">
            <table className="telemetry-table">
              <thead>
                <tr>
                  <th>Method</th>
                  <th>Endpoint</th>
                  <th>Pipeline</th>
                  <th>Status</th>
                  <th>Latency</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {events.map((evt) => (
                  <tr key={evt.id}>
                    <td>
                      <span className={`method-badge method-${evt.method}`}>{evt.method}</span>
                    </td>
                    <td className="mono-cell">{evt.endpoint}</td>
                    <td>{evt.targetService}</td>
                    <td>
                      <span className={`status-dot ${evt.ok ? 'ok' : 'err'}`}>
                        {evt.status || 'ERR'}
                      </span>
                    </td>
                    <td className="mono-cell">{evt.durationMs} ms</td>
                    <td className="mono-cell">
                      {new Date(evt.timestamp).toLocaleTimeString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
