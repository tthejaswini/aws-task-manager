# Cloud-Based Task Management System (AWS Serverless)

A production-quality, full-stack serverless **Task Management Dashboard** built with **React + Vite** and **AWS API Gateway, AWS Lambda (Node.js 22), Amazon DynamoDB + Streams, Amazon S3 (Pre-Signed URLs), Amazon EventBridge, Amazon SNS, Amazon SQS (DLQ), and Amazon CloudWatch**—provisioned entirely as Infrastructure as Code with **AWS CDK (TypeScript)** and hosted on **AWS Amplify**.

---

## Live Deployment

| Resource | Link / Identifier |
|---|---|
| **Live Web App (AWS Amplify)** | [https://main.dczrcgzw2k8cz.amplifyapp.com](https://main.dczrcgzw2k8cz.amplifyapp.com) |
| **API Gateway Endpoint** | `https://dcp3c110r4.execute-api.ap-south-1.amazonaws.com` |
| **GitHub Repository** | [https://github.com/tthejaswini/aws-task-manager](https://github.com/tthejaswini/aws-task-manager) |
| **AWS Region** | `ap-south-1` (Asia Pacific — Mumbai) |
| **CloudWatch Dashboard** | `AwsTaskManagerStack-Observability` |

---

## Table of Contents

1. [Project Overview](#project-overview)
2. [Architecture Diagram](#architecture-diagram)
3. [Technology Stack](#technology-stack)
4. [Features](#features)
5. [Project Structure](#project-structure)
6. [Local Setup & Testing](#local-setup--testing)
7. [AWS Deployment Instructions](#aws-deployment-instructions)
8. [API Documentation](#api-documentation)
9. [Monitoring & Observability](#monitoring--observability)
10. [CI/CD Pipeline](#cicd-pipeline)
11. [Cleaning Up AWS Resources](#cleaning-up-aws-resources)

---

## Project Overview

This project demonstrates end-to-end cloud engineering on AWS without managing servers or manually creating resources in the AWS Console. Beyond standard CRUD, it implements real-world event-driven and distributed AWS patterns:
- **Event-Driven Audit Trail**: DynamoDB Streams automatically capture every task creation, update, completion, and deletion into an immutable `TaskAuditTable`.
- **Secure Direct-to-S3 Uploads**: Short-lived (5-minute) S3 pre-signed URLs allow the browser to upload and download task attachments directly to a private S3 bucket (`BlockPublicAccess.BLOCK_ALL`).
- **Scheduled Notifications & Failure Resilience**: An EventBridge daily cron rule triggers a digest Lambda to send overdue task alerts via SNS, backed by an encrypted SQS Dead-Letter Queue (DLQ) and CloudWatch alarm.
- **Full Observability**: Structured JSON logs, API Gateway access logs, a multi-layer CloudWatch Dashboard, and 9 CloudWatch Alarms.

---

## Architecture Diagram

```
┌──────────────────────────────────┐
│     React + Vite Frontend        │
│     (AWS Amplify Hosting)        │
└─────────┬──────────────┬─────────┘
          │ HTTPS        │ Direct PUT / GET (Pre-Signed URL)
          ▼              ▼
┌─────────────────┐   ┌───────────────────────────────┐
│  API Gateway    │   │   Private Amazon S3 Bucket    │
│  (HTTP API v2)  │   │   (AttachmentsBucket, SSL)    │
└────────┬────────┘   └───────────────────────────────┘
         │                       ▲
         ├───────────────────────┴── GetAttachmentUrl Lambda
         │
         ├──► CreateTask / GetTasks / UpdateTask / DeleteTask Lambdas
         │         │
         │         ▼
         │    ┌──────────────────────┐     DynamoDB Streams     ┌───────────────┐
         │    │  TasksTable (DDB)    │─────────────────────────►│ AuditTrailFn  │
         │    └──────────────────────┘                          └───────┬───────┘
         │                                                              ▼
         └──► GetAuditLogs Lambda ◄───────────────────────────── TaskAuditTable (DDB)

  Amazon EventBridge (Daily 09:00 UTC)
         │
         ▼
  ┌───────────────────┐     Publish     ┌───────────────────┐
  │NotifyOverdueTasks │────────────────►│    Amazon SNS     │──► Email Alerts
  │      Lambda       │                 │ OverdueTasksTopic │
  └─────────┬─────────┘                 └───────────────────┘
            │ On Failure (DLQ)
            ▼
  ┌───────────────────┐
  │   Amazon SQS      │  ──► CloudWatch DLQ Alarm
  │ OverdueAlertsDlq  │
  └───────────────────┘

  All 8 Lambdas + API Gateway + DynamoDB + SQS ──► Amazon CloudWatch
                                                   (Structured Logs, Dashboard, 9 Alarms)
```

---

## Technology Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 19, Vite, JavaScript (ES Modules), CSS3 |
| **Hosting** | AWS Amplify Hosting (`amplify.yml`) |
| **API** | Amazon API Gateway (HTTP API v2, CORS, Access Logs) |
| **Compute** | AWS Lambda (8 Node.js 22.x handlers, AWS SDK v3) |
| **Database** | Amazon DynamoDB (`TasksTable` with Streams + `TaskAuditTable`) |
| **Storage** | Amazon S3 (Private bucket + Pre-Signed URLs) |
| **Messaging & Scheduling** | Amazon EventBridge, Amazon SNS, Amazon SQS (DLQ) |
| **IaC** | AWS CDK v2 (TypeScript) |
| **Observability** | Amazon CloudWatch Logs, Metrics, Dashboard, 9 Alarms |
| **CI/CD & Testing** | GitHub Actions, Vitest + React Testing Library, `node:test`, CDK Assertions |

---

## Features

### Task Management Dashboard
- Create, view, edit, and delete tasks
- One-click completion toggle (`PENDING` / `COMPLETED`) and inline priority cycling (`LOW`, `MEDIUM`, `HIGH`)
- Set task deadlines (`YYYY-MM-DD`) with automatic overdue detection and alert banner
- Search by title, filter by status/priority, and sort by newest, due date, or priority
- Clickable stat cards (Total, Completed, Pending, High-Priority) + animated completion progress bar
- Visual **Priority Mix** and **Deadline Health** insights

### Cloud-Native Capabilities
- **S3 File Attachments**: Attach and download files directly to a private S3 bucket using pre-signed URLs
- **Activity Audit Feed**: Real-time audit timeline powered by DynamoDB Streams
- **Live System Telemetry**: In-app view showing API request latency (`ms`), HTTP status codes, and active AWS service flow
- **Automatic Local Mock Fallback**: Works offline in `localStorage` mode whenever `VITE_API_BASE_URL` is unset

---

## Project Structure

```text
aws-task-manager/
├── .github/workflows/ci.yml           # GitHub Actions CI pipeline
├── backend/
│   ├── src/
│   │   ├── handlers/
│   │   │   ├── createTask.mjs         # POST /tasks
│   │   │   ├── getTasks.mjs           # GET /tasks
│   │   │   ├── updateTask.mjs         # PUT /tasks/{taskId}
│   │   │   ├── deleteTask.mjs         # DELETE /tasks/{taskId}
│   │   │   ├── auditTrail.mjs         # DynamoDB Stream -> TaskAuditTable
│   │   │   ├── getAuditLogs.mjs       # GET /audit
│   │   │   ├── getAttachmentUrl.mjs   # POST & GET /tasks/{taskId}/attachment-url
│   │   │   └── notifyOverdueTasks.mjs # EventBridge daily -> SNS (+ SQS DLQ)
│   │   └── lib/
│   │       ├── dynamodb.mjs           # DynamoDB DocumentClient
│   │       ├── logger.mjs             # Structured JSON CloudWatch logger
│   │       ├── response.mjs           # HTTP response & CORS helpers
│   │       └── validation.mjs         # Input validation
│   └── tests/handlers.test.mjs        # Backend unit & error-handling tests
├── infrastructure/
│   ├── bin/app.ts                     # CDK app entrypoint
│   ├── lib/task-manager-stack.ts      # Complete AWS CDK stack
│   └── test/task-manager-stack.test.mjs
├── src/
│   ├── components/
│   │   ├── ActivityFeed.jsx
│   │   ├── DashboardInsights.jsx
│   │   ├── DashboardStats.jsx
│   │   ├── Sidebar.jsx
│   │   ├── SystemTelemetry.jsx
│   │   ├── TaskCard.jsx
│   │   ├── TaskFilters.jsx
│   │   ├── TaskForm.jsx
│   │   └── TaskList.jsx
│   ├── services/api.js
│   ├── services/mockTasks.js
│   └── test/App.test.jsx
├── amplify.yml
├── .env.example
└── README.md
```

---

## Local Setup & Testing

```bash
# 1. Run frontend locally (uses mock store if VITE_API_BASE_URL is unset)
npm install
npm run dev

# 2. Run all tests
npm run lint && npm test
cd backend && npm install && npm test
cd ../infrastructure && npm install && npm run build && npm test
```

---

## AWS Deployment Instructions

1. **Configure AWS CLI**:
   ```bash
   aws configure
   aws sts get-caller-identity
   ```
2. **Bootstrap & Deploy CDK Stack**:
   ```bash
   cd infrastructure
   npm install
   npx cdk bootstrap
   npx cdk deploy
   # Optional: subscribe an email to daily overdue alerts
   npx cdk deploy -c alertEmail=you@example.com
   ```
3. **Connect Frontend**:
   Set `VITE_API_BASE_URL` in `.env.local` (or in AWS Amplify environment variables) to the deployed `ApiUrl` output, then build (`npm run build`) or deploy via AWS Amplify.

---

## API Documentation

Base URL: `https://dcp3c110r4.execute-api.ap-south-1.amazonaws.com`

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/tasks` | Create a new task (`201 Created`) |
| `GET` | `/tasks` | List tasks (optional `?status=` and `?priority=`) |
| `PUT` | `/tasks/{taskId}` | Update task fields or status (`200 OK`, `404` if missing) |
| `DELETE` | `/tasks/{taskId}` | Delete a task (`200 OK`, `404` if missing) |
| `GET` | `/audit` | Fetch recent DynamoDB Streams audit events |
| `POST` | `/tasks/{taskId}/attachment-url` | Generate 5-min S3 pre-signed upload URL |
| `GET` | `/tasks/{taskId}/attachment-url?key=...` | Generate 5-min S3 pre-signed download URL |

---

## Monitoring & Observability

- **CloudWatch Dashboard (`AwsTaskManagerStack-Observability`)**: Tracks Lambda invocations, errors, average duration, API Gateway requests & 4xx/5xx errors, DynamoDB consumed capacity, and SQS DLQ depth.
- **CloudWatch Alarms**: 9 alarms total (1 error alarm per Lambda + 1 SQS DLQ message alarm).
- **Structured Logging**: Single-line JSON logs with `timestamp`, `level`, `service`, `requestId`, `taskId`, and `durationMs` (14-day retention).

---

## CI/CD Pipeline

[.github/workflows/ci.yml](.github/workflows/ci.yml) runs on every push and pull request to `main`:
- Frontend ESLint, Vite build, and Vitest suite
- Backend Lambda `node:test` suite
- AWS CDK TypeScript build, assertion tests, and `cdk synth`

---

## Cleaning Up AWS Resources

```bash
aws amplify delete-app --app-id dczrcgzw2k8cz --region ap-south-1
cd infrastructure && npx cdk destroy
```
