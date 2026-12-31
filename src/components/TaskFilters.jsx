const STATUS_OPTIONS = [
  { value: 'ALL', label: 'All' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'COMPLETED', label: 'Completed' },
];

export default function TaskFilters({
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusChange,
  priorityFilter,
  onPriorityChange,
  sortBy,
  onSortChange,
}) {
  return (
    <div className="filters-bar">
      <input
        type="search"
        className="form-control search-input"
        placeholder="Search tasks by title..."
        aria-label="Search tasks by title"
        value={searchQuery}
        onChange={(event) => onSearchChange(event.target.value)}
      />

      <div className="filter-pills" role="group" aria-label="Filter by status">
        {STATUS_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            className={`filter-pill ${statusFilter === option.value ? 'active' : ''}`}
            onClick={() => onStatusChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>

      <select
        className="form-control"
        style={{ width: 'auto', minWidth: '140px' }}
        aria-label="Filter by priority"
        value={priorityFilter}
        onChange={(event) => onPriorityChange(event.target.value)}
      >
        <option value="ALL">All Priorities</option>
        <option value="HIGH">High Priority</option>
        <option value="MEDIUM">Medium Priority</option>
        <option value="LOW">Low Priority</option>
      </select>

      <select
        className="form-control"
        style={{ width: 'auto', minWidth: '150px' }}
        aria-label="Sort tasks"
        value={sortBy}
        onChange={(event) => onSortChange(event.target.value)}
      >
        <option value="NEWEST">Sort: Newest</option>
        <option value="DUE_DATE">Sort: Due Date</option>
        <option value="PRIORITY_HIGH">Sort: Priority</option>
      </select>
    </div>
  );
}
