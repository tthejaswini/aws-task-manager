import { useState } from 'react';

function getInitialFormState(editingTask) {
  if (!editingTask) {
    return {
      title: '',
      description: '',
      priority: 'MEDIUM',
      dueDate: '',
    };
  }
  return {
    title: editingTask.title || '',
    description: editingTask.description || '',
    priority: editingTask.priority || 'MEDIUM',
    dueDate: editingTask.dueDate || '',
  };
}

export default function TaskForm({ editingTask, onSubmit, onCancelEdit, isSubmitting }) {
  const [formData, setFormData] = useState(() => getInitialFormState(editingTask));
  const [validationError, setValidationError] = useState('');

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!formData.title.trim()) {
      setValidationError('Task title is required.');
      return;
    }

    setValidationError('');
    const success = await onSubmit({
      title: formData.title.trim(),
      description: formData.description.trim(),
      priority: formData.priority,
      dueDate: formData.dueDate,
    });

    if (success && !editingTask) {
      setFormData(getInitialFormState(null));
    }
  };

  return (
    <section className="panel" aria-label={editingTask ? 'Edit task' : 'Create task'}>
      <h2 className="panel-title">{editingTask ? 'Edit Task' : 'Create New Task'}</h2>

      <form className="task-form" onSubmit={handleSubmit} noValidate>
        {validationError && (
          <div className="alert alert-error" role="alert">
            <span>{validationError}</span>
          </div>
        )}

        <div className="form-group">
          <label htmlFor="task-title">Title *</label>
          <input
            id="task-title"
            name="title"
            type="text"
            className="form-control"
            placeholder="e.g., Configure DynamoDB table"
            value={formData.title}
            onChange={handleChange}
            maxLength={120}
            required
          />
        </div>

        <div className="form-group">
          <label htmlFor="task-description">Description</label>
          <textarea
            id="task-description"
            name="description"
            rows="3"
            className="form-control"
            placeholder="Add implementation notes or acceptance criteria..."
            value={formData.description}
            onChange={handleChange}
            maxLength={500}
          />
        </div>

        <div className="form-row">
          <div className="form-group">
            <label htmlFor="task-priority">Priority</label>
            <select
              id="task-priority"
              name="priority"
              className="form-control"
              value={formData.priority}
              onChange={handleChange}
            >
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="task-due-date">Due Date</label>
            <input
              id="task-due-date"
              name="dueDate"
              type="date"
              className="form-control"
              value={formData.dueDate}
              onChange={handleChange}
            />
          </div>
        </div>

        <div className="form-actions">
          <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
            {isSubmitting
              ? 'Saving...'
              : editingTask
                ? 'Update Task'
                : 'Add Task'}
          </button>

          {editingTask && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onCancelEdit}
              disabled={isSubmitting}
            >
              Cancel
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
