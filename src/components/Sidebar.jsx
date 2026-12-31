export default function Sidebar({
  activeView,
  onSelectView,
  counts,
  isAwsConnected,
  isOpen,
  onClose,
}) {
  const navItems = [
    { id: 'ALL', label: 'All Tasks', count: counts.total },
    { id: 'PENDING', label: 'Pending', count: counts.pending },
    { id: 'COMPLETED', label: 'Completed', count: counts.completed },
    { id: 'HIGH_PRIORITY', label: 'High Priority', count: counts.highPriority },
    { id: 'ACTIVITY', label: 'Activity Feed', count: null },
    { id: 'TELEMETRY', label: 'System Telemetry', count: null },
  ];

  const handleNavClick = (id) => {
    onSelectView(id);
    onClose();
  };

  return (
    <>
      <div
        className={`sidebar-backdrop ${isOpen ? 'open' : ''}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className={`sidebar ${isOpen ? 'open' : ''}`} aria-label="Task navigation">
        <div className="sidebar-brand">
          <div className="brand-icon" aria-hidden="true">
            CT
          </div>
          <div>
            <div className="brand-title">CloudTask</div>
            <div className="brand-subtitle">AWS Serverless</div>
          </div>
        </div>

        <nav className="sidebar-nav">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`nav-item ${activeView === item.id ? 'active' : ''}`}
              onClick={() => handleNavClick(item.id)}
            >
              <span>{item.label}</span>
              {item.count !== null && <span className="nav-badge">{item.count}</span>}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div>Backend Mode</div>
          <span className={`mode-pill ${isAwsConnected ? 'aws' : 'mock'}`}>
            {isAwsConnected ? 'AWS API Gateway' : 'Local Mock Store'}
          </span>
        </div>
      </aside>
    </>
  );
}
