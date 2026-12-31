import { useRef } from 'react';

function isOverdue(dueDate, status) {
  if (!dueDate || status === 'COMPLETED') return false;
  const today = new Date().toISOString().slice(0, 10);
  return dueDate < today;
}

export default function TaskCard({
  task,
  onToggleStatus,
  onCyclePriority,
  onEdit,
  onDelete,
  onUploadAttachment,
  onDownloadAttachment,
  isBusy,
}) {
  const fileInputRef = useRef(null);
  const completed = task.status === 'COMPLETED';
  const overdue = isOverdue(task.dueDate, task.status);

  const handleFileChange = (event) => {
    const file = event.target.files?.[0];
    if (file && onUploadAttachment) {
      onUploadAttachment(task.taskId, file);
    }
    event.target.value = '';
  };

  return (
    <article className={`task-card priority-${task.priority} ${completed ? 'completed' : ''}`}>
      <div className="task-card-header">
        <div className="task-title-row">
          <input
            type="checkbox"
            className="task-checkbox"
            checked={completed}
            onChange={() => onToggleStatus(task)}
            disabled={isBusy}
            aria-label={`Mark "${task.title}" as ${completed ? 'pending' : 'completed'}`}
          />
          <h3 className="task-title">{task.title}</h3>
        </div>

        <div className="task-actions">
          <input
            ref={fileInputRef}
            type="file"
            hidden
            onChange={handleFileChange}
            aria-label={`Attach file to "${task.title}"`}
          />
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => fileInputRef.current?.click()}
            disabled={isBusy}
          >
            Attach
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => onEdit(task)}
            disabled={isBusy}
          >
            Edit
          </button>
          <button
            type="button"
            className="btn btn-danger-ghost"
            onClick={() => onDelete(task.taskId)}
            disabled={isBusy}
          >
            Delete
          </button>
        </div>
      </div>

      {task.description && <p className="task-description">{task.description}</p>}

      <div className="task-meta">
        <button
          type="button"
          className={`badge badge-priority-btn badge-priority-${task.priority}`}
          onClick={() => onCyclePriority?.(task)}
          disabled={isBusy}
          title="Click to cycle priority"
        >
          {task.priority}
        </button>
        <span className={`badge badge-status-${task.status}`}>
          {task.status}
        </span>
        {task.dueDate && (
          <span className={`due-date ${overdue ? 'overdue' : ''}`}>
            Due: {task.dueDate}
            {overdue ? ' (Overdue)' : ''}
          </span>
        )}
        {task.attachmentName && (
          <button
            type="button"
            className="attachment-pill"
            onClick={() => onDownloadAttachment?.(task)}
            disabled={isBusy}
          >
            File: {task.attachmentName}
          </button>
        )}
      </div>
    </article>
  );
}
