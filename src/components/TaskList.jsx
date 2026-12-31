import TaskCard from './TaskCard';

export default function TaskList({
  tasks,
  loading,
  onToggleStatus,
  onCyclePriority,
  onEdit,
  onDelete,
  onUploadAttachment,
  onDownloadAttachment,
  busyTaskId,
}) {
  if (loading) {
    return (
      <div className="empty-state" role="status">
        <h3>Loading tasks...</h3>
        <p>Fetching your task list.</p>
      </div>
    );
  }

  if (tasks.length === 0) {
    return (
      <div className="empty-state">
        <h3>No matching tasks</h3>
        <p>Create a new task or adjust your search and filter criteria.</p>
      </div>
    );
  }

  return (
    <div className="task-list">
      {tasks.map((task) => (
        <TaskCard
          key={task.taskId}
          task={task}
          onToggleStatus={onToggleStatus}
          onCyclePriority={onCyclePriority}
          onEdit={onEdit}
          onDelete={onDelete}
          onUploadAttachment={onUploadAttachment}
          onDownloadAttachment={onDownloadAttachment}
          isBusy={busyTaskId === task.taskId}
        />
      ))}
    </div>
  );
}
