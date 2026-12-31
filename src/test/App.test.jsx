import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import App from '../App';

describe('Task Management Dashboard', () => {
  it('renders dashboard stats and initial tasks', async () => {
    render(<App />);

    expect(await screen.findByText('Design DynamoDB Task Schema')).toBeInTheDocument();
    expect(screen.getByText('Total Tasks')).toBeInTheDocument();
    expect(screen.getByText('Completed Tasks')).toBeInTheDocument();
    expect(screen.getByText('Pending Tasks')).toBeInTheDocument();
    expect(screen.getByText('High-Priority Tasks')).toBeInTheDocument();
  });

  it('creates, completes, searches, and deletes a task', async () => {
    const user = userEvent.setup();
    render(<App />);

    await screen.findByText('Design DynamoDB Task Schema');

    // Create a new task
    await user.type(screen.getByLabelText(/^title/i), 'Deploy CDK Stack');
    await user.type(screen.getByLabelText(/description/i), 'Run cdk deploy in us-east-1');
    await user.selectOptions(screen.getByLabelText(/^priority$/i), 'HIGH');
    await user.click(screen.getByRole('button', { name: /add task/i }));

    expect(await screen.findByText('Deploy CDK Stack')).toBeInTheDocument();

    // Search for the newly created task
    const searchInput = screen.getByLabelText(/search tasks by title/i);
    await user.type(searchInput, 'Deploy CDK');
    expect(screen.getByText('Deploy CDK Stack')).toBeInTheDocument();
    expect(screen.queryByText('Design DynamoDB Task Schema')).not.toBeInTheDocument();

    // Toggle completion status
    const checkbox = screen.getByRole('checkbox', { name: /mark "deploy cdk stack" as completed/i });
    await user.click(checkbox);
    await waitFor(() => {
      expect(checkbox).toBeChecked();
    });

    // Delete the task
    await user.click(screen.getByRole('button', { name: /^delete$/i }));
    await waitFor(() => {
      expect(screen.queryByText('Deploy CDK Stack')).not.toBeInTheDocument();
    });

    // Switch to Activity Feed and verify audit trail events
    await user.click(screen.getByRole('button', { name: /activity feed/i }));
    expect(await screen.findByText('Activity Audit Feed')).toBeInTheDocument();
    expect(screen.getByText('DELETED')).toBeInTheDocument();

    // Switch to System Telemetry and verify live request trace
    await user.click(screen.getByRole('button', { name: /system telemetry/i }));
    expect(await screen.findByText(/Serverless Architecture & Live Telemetry/i)).toBeInTheDocument();
    expect(screen.getByText(/Recent Request Trace/i)).toBeInTheDocument();
  });

  it('shows validation error when submitting an empty title', async () => {
    const user = userEvent.setup();
    render(<App />);

    await screen.findByText('Design DynamoDB Task Schema');
    await user.click(screen.getByRole('button', { name: /add task/i }));

    expect(screen.getByRole('alert')).toHaveTextContent('Task title is required.');
  });
});
