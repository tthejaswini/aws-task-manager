import { useCallback, useEffect, useMemo, useState } from 'react';
import './App.css';
import ActivityFeed from './components/ActivityFeed';
import DashboardInsights from './components/DashboardInsights';
import DashboardStats from './components/DashboardStats';
import Sidebar from './components/Sidebar';
import SystemTelemetry from './components/SystemTelemetry';
import TaskFilters from './components/TaskFilters';
import TaskForm from './components/TaskForm';
import TaskList from './components/TaskList';
import {
  clearTelemetryEvents,
  createTask,
  deleteTask,
  getAttachmentDownloadUrl,
  getAuditLogs,
  getTasks,
  getTelemetryEvents,
  isAwsApiConfigured,
  subscribeTelemetry,
  updateTask,
  uploadTaskAttachment,
} from './services/api';

export default function App() {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState(null);
  const [editingTask, setEditingTask] = useState(null);

  const [sidebarView, setSidebarView] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('NEWEST');
  const [searchQuery, setSearchQuery] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [auditLogs, setAuditLogs] = useState([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [telemetryEvents, setTelemetryEvents] = useState(() => getTelemetryEvents());
  const [toast, setToast] = useState('');

  const awsConnected = isAwsApiConfigured();

  const showToast = useCallback((message) => {
    setToast(message);
    setTimeout(() => {
      setToast((current) => (current === message ? '' : current));
    }, 3000);
  }, []);

  useEffect(() => {
    return subscribeTelemetry(setTelemetryEvents);
  }, []);

  const fetchTasks = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getTasks();
      setTasks(data);
    } catch (err) {
      setError(err.message || 'Failed to load tasks.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    getTasks()
      .then((data) => {
        if (active) {
          setTasks(data);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err.message || 'Failed to load tasks.');
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const stats = useMemo(() => {
    const total = tasks.length;
    const completed = tasks.filter((t) => t.status === 'COMPLETED').length;
    const pending = tasks.filter((t) => t.status === 'PENDING').length;
    const highPriority = tasks.filter((t) => t.priority === 'HIGH').length;
    const completionPct = total > 0 ? Math.round((completed / total) * 100) : 0;
    const today = new Date().toISOString().slice(0, 10);
    const overdue = tasks.filter(
      (t) => t.status !== 'COMPLETED' && t.dueDate && t.dueDate < today,
    ).length;
    return { total, completed, pending, highPriority, completionPct, overdue };
  }, [tasks]);

  const fetchAuditLogs = useCallback(async () => {
    setAuditLoading(true);
    setError('');
    try {
      const data = await getAuditLogs();
      setAuditLogs(data);
    } catch (err) {
      setError(err.message || 'Failed to load activity feed.');
    } finally {
      setAuditLoading(false);
    }
  }, []);

  const handleSelectSidebarView = (view) => {
    setSidebarView(view);
    if (view === 'ACTIVITY') {
      fetchAuditLogs();
      return;
    }
    if (view === 'PENDING' || view === 'COMPLETED') {
      setStatusFilter(view);
      setPriorityFilter('ALL');
    } else if (view === 'HIGH_PRIORITY') {
      setStatusFilter('ALL');
      setPriorityFilter('HIGH');
    } else {
      setStatusFilter('ALL');
      setPriorityFilter('ALL');
    }
  };

  const filteredTasks = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const priorityRank = { HIGH: 0, MEDIUM: 1, LOW: 2 };

    return tasks
      .filter((task) => {
        if (statusFilter !== 'ALL' && task.status !== statusFilter) {
          return false;
        }
        if (priorityFilter !== 'ALL' && task.priority !== priorityFilter) {
          return false;
        }
        if (query && !task.title.toLowerCase().includes(query)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'PRIORITY_HIGH') {
          return (priorityRank[a.priority] ?? 3) - (priorityRank[b.priority] ?? 3);
        }
        if (sortBy === 'DUE_DATE') {
          if (!a.dueDate && !b.dueDate) return 0;
          if (!a.dueDate) return 1;
          if (!b.dueDate) return -1;
          return a.dueDate.localeCompare(b.dueDate);
        }
        return (b.createdAt || '').localeCompare(a.createdAt || '');
      });
  }, [tasks, statusFilter, priorityFilter, searchQuery, sortBy]);

  const handleFormSubmit = async (formData) => {
    setIsSubmitting(true);
    setError('');
    try {
      if (editingTask) {
        const updated = await updateTask(editingTask.taskId, formData);
        setTasks((prev) =>
          prev.map((t) => (t.taskId === editingTask.taskId ? updated : t)),
        );
        setEditingTask(null);
        showToast('Task updated.');
      } else {
        const created = await createTask(formData);
        setTasks((prev) => [created, ...prev]);
        showToast('Task added.');
      }
      return true;
    } catch (err) {
      setError(err.message || 'Failed to save task.');
      return false;
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleStatus = async (task) => {
    const nextStatus = task.status === 'COMPLETED' ? 'PENDING' : 'COMPLETED';
    setBusyTaskId(task.taskId);
    setError('');
    try {
      const updated = await updateTask(task.taskId, { status: nextStatus });
      setTasks((prev) =>
        prev.map((t) => (t.taskId === task.taskId ? updated : t)),
      );
      showToast(`Marked as ${nextStatus.toLowerCase()}.`);
    } catch (err) {
      setError(err.message || 'Failed to update task status.');
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleCyclePriority = async (task) => {
    const order = ['LOW', 'MEDIUM', 'HIGH'];
    const nextPriority = order[(order.indexOf(task.priority) + 1) % order.length];
    setBusyTaskId(task.taskId);
    setError('');
    try {
      const updated = await updateTask(task.taskId, { priority: nextPriority });
      setTasks((prev) =>
        prev.map((t) => (t.taskId === task.taskId ? updated : t)),
      );
      showToast(`Priority changed to ${nextPriority}.`);
    } catch (err) {
      setError(err.message || 'Failed to update priority.');
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleDeleteTask = async (taskId) => {
    setBusyTaskId(taskId);
    setError('');
    try {
      await deleteTask(taskId);
      setTasks((prev) => prev.filter((t) => t.taskId !== taskId));
      if (editingTask?.taskId === taskId) {
        setEditingTask(null);
      }
    } catch (err) {
      setError(err.message || 'Failed to delete task.');
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleUploadAttachment = async (taskId, file) => {
    setBusyTaskId(taskId);
    setError('');
    try {
      const updated = await uploadTaskAttachment(taskId, file);
      setTasks((prev) =>
        prev.map((t) => (t.taskId === taskId ? updated : t)),
      );
    } catch (err) {
      setError(err.message || 'Failed to upload attachment.');
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleDownloadAttachment = async (task) => {
    setBusyTaskId(task.taskId);
    setError('');
    try {
      const url = await getAttachmentDownloadUrl(task.taskId, task.attachmentKey);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err.message || 'Failed to download attachment.');
    } finally {
      setBusyTaskId(null);
    }
  };

  return (
    <div className="app-shell">
      <Sidebar
        activeView={sidebarView}
        onSelectView={handleSelectSidebarView}
        counts={stats}
        isAwsConnected={awsConnected}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      <main className="main-content">
        <header className="top-header">
          <div className="header-left">
            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
            >
              Menu
            </button>
            <div>
              <h1 className="page-title">Task Management Dashboard</h1>
              <p className="page-subtitle">
                Serverless task tracking backed by API Gateway, Lambda, and DynamoDB
              </p>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={fetchTasks}
            disabled={loading}
          >
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </header>

        {error && (
          <div className="alert alert-error" role="alert">
            <span>{error}</span>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setError('')}
            >
              Dismiss
            </button>
          </div>
        )}

        {toast && (
          <div className="toast-banner" role="status">
            <span>{toast}</span>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ color: '#ffffff' }}
              onClick={() => setToast('')}
            >
              Close
            </button>
          </div>
        )}

        {stats.overdue > 0 && sidebarView !== 'ACTIVITY' && sidebarView !== 'TELEMETRY' && (
          <div className="alert alert-overdue" role="status">
            <span>
              You have <strong>{stats.overdue}</strong> overdue pending task{stats.overdue > 1 ? 's' : ''}.
            </span>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => handleSelectSidebarView('PENDING')}
            >
              View Pending
            </button>
          </div>
        )}

        <DashboardStats stats={stats} onSelectFilter={handleSelectSidebarView} />

        <DashboardInsights tasks={tasks} />

        <div className="progress-banner" aria-label="Overall task completion">
          <div className="progress-header">
            <span>Overall Completion Progress</span>
            <span>{stats.completionPct}% ({stats.completed}/{stats.total})</span>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${stats.completionPct}%` }} />
          </div>
        </div>

        {sidebarView === 'ACTIVITY' ? (
          <ActivityFeed
            logs={auditLogs}
            loading={auditLoading}
            onRefresh={fetchAuditLogs}
          />
        ) : sidebarView === 'TELEMETRY' ? (
          <SystemTelemetry
            events={telemetryEvents}
            onClear={clearTelemetryEvents}
            isAwsConnected={awsConnected}
          />
        ) : (
          <div className="dashboard-grid">
            <TaskForm
              key={editingTask?.taskId || 'create-task'}
              editingTask={editingTask}
              onSubmit={handleFormSubmit}
              onCancelEdit={() => setEditingTask(null)}
              isSubmitting={isSubmitting}
            />

            <section className="panel" aria-label="Task list">
              <h2 className="panel-title">Tasks ({filteredTasks.length})</h2>

              <TaskFilters
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                statusFilter={statusFilter}
                onStatusChange={setStatusFilter}
                priorityFilter={priorityFilter}
                onPriorityChange={setPriorityFilter}
                sortBy={sortBy}
                onSortChange={setSortBy}
              />

              <TaskList
                tasks={filteredTasks}
                loading={loading}
                onToggleStatus={handleToggleStatus}
                onCyclePriority={handleCyclePriority}
                onEdit={setEditingTask}
                onDelete={handleDeleteTask}
                onUploadAttachment={handleUploadAttachment}
                onDownloadAttachment={handleDownloadAttachment}
                busyTaskId={busyTaskId}
              />
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
