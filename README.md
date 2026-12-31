# Cloud-Based Task Management System (AWS Serverless)

A production-quality, serverless **Task Management Dashboard** built with **React + Vite** on the frontend and **AWS API Gateway, AWS Lambda (Node.js 22), Amazon DynamoDB, and Amazon CloudWatch** on the backend—provisioned entirely with **AWS CDK (TypeScript)**.

---

## Table of Contents

1. [Project Overview](#project-overview)
2. [Problem Statement](#problem-statement)
3. [Architecture Diagram](#architecture-diagram)
4. [Technology Stack](#technology-stack)
5. [Features](#features)
6. [Project Structure](#project-structure)
7. [Local Setup & Testing](#local-setup--testing)
8. [AWS Deployment Instructions](#aws-deployment-instructions)
9. [API Documentation](#api-documentation)
10. [Monitoring & Observability](#monitoring--observability)
11. [Potential AWS Charges](#potential-aws-charges)
12. [Screenshots](#screenshots)
13. [Future Improvements](#future-improvements)

---

## Project Overview

This project demonstrates how to architect, build, test, monitor, and deploy a serverless full-stack web application on AWS without managing servers or manually clicking through the AWS Console. Every cloud resource—DynamoDB table, four single-purpose Lambda functions, HTTP API Gateway, least-privilege IAM policies, CloudWatch log groups, dashboard, and error alarms—is defined as code using **AWS CDK**.

---

## Problem Statement

Traditional server-based task applications require provisioning and patching servers, configuring load balancers, and paying for idle capacity. By using a serverless event-driven architecture:
- **Compute scales automatically** per request via AWS Lambda.
- **Storage scales on-demand** with DynamoDB `PAY_PER_REQUEST` billing.
- **Observability is built in** using structured JSON logs, CloudWatch metrics, dashboards, and error alarms.

---

## Architecture Diagram

```
┌───────────────────────────┐
│   React + Vite Frontend   │
│   (AWS Amplify Hosting)   │
└─────────────┬─────────────┘
              │ HTTPS (JSON / CORS)
              ▼
┌───────────────────────────┐
│  Amazon API Gateway       │
│  (HTTP API v2 + Logs)     │
└─────────────┬─────────────┘
              │
     ┌────────┴────────┬────────────────┬────────────────┐
     ▼                 ▼                ▼                ▼
┌──────────┐     ┌──────────┐     ┌──────────┐     ┌──────────┐
│CreateTask│     │ GetTasks │     │UpdateTask│     │DeleteTask│
│  Lambda  │     │  Lambda  │     │  Lambda  │     │  Lambda  │
└────┬─────┘     └────┬─────┘     └────┬─────┘     └────┬─────┘
     │ PutItem        │ Scan           │ UpdateItem     │ DeleteItem
     └────────────────┴────────┬───────┴────────────────┘
                               ▼
                 ┌───────────────────────────┐
                 │     Amazon DynamoDB       │
                 │  TasksTable (PK: taskId)  │
                 └───────────────────────────┘

  All Lambdas & API Gateway ──► Amazon CloudWatch
                                (Structured Logs, Dashboard, Error Alarms)

  Amazon EventBridge (Daily 09:00 UTC)
         │
         ▼
  ┌───────────────────┐     Publish     ┌───────────────────┐
  │NotifyOverdueTasks │────────────────►│    Amazon SNS     │──► Email Alerts
  │      Lambda       │                 │ OverdueTasksTopic │
  └─────────┬─────────┘                 └───────────────────┘
            │ Scan (PENDING <= today)
            ▼
       TasksTable (DynamoDB)
```

---

## Technology Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 19, Vite, JavaScript (ES Modules), CSS3 |
| **Backend** | AWS Lambda (Node.js 22.x), AWS SDK for JavaScript v3 |
| **API** | Amazon API Gateway (HTTP API v2) |
| **Database** | Amazon DynamoDB (`PAY_PER_REQUEST`, PITR enabled) |
| **IaC** | AWS CDK v2 (TypeScript) |
| **Observability** | Amazon CloudWatch Logs, Metrics, Dashboard, Alarms |
| **Hosting** | AWS Amplify Hosting (`amplify.yml` included) |
| **Testing** | Vitest + React Testing Library, Node `node:test`, CDK Assertions |

---

## Features

- Create, view, edit, and delete tasks
- Toggle task completion status (`PENDING` / `COMPLETED`)
- Assign priority levels (`LOW`, `MEDIUM`, `HIGH`)
- Set task deadlines (`YYYY-MM-DD`) with automatic overdue detection
- Filter tasks by status and priority, and search by title
- Real-time dashboard statistics:
  - Total Tasks
  - Completed Tasks
  - Pending Tasks
  - High-Priority Tasks
- Responsive sidebar navigation and mobile-friendly layout
- Automatic fallback to local mock storage when `VITE_API_BASE_URL` is unset

---

## Project Structure

```text
aws-task-manager/
├── backend/
│   ├── src/
│   │   ├── handlers/
│   │   │   ├── createTask.mjs       # POST /tasks
│   │   │   ├── getTasks.mjs         # GET /tasks
│   │   │   ├── updateTask.mjs       # PUT /tasks/{taskId}
│   │   │   └── deleteTask.mjs       # DELETE /tasks/{taskId}
│   │   └── lib/
│   │       ├── dynamodb.mjs         # DynamoDB DocumentClient setup
│   │       ├── logger.mjs           # Structured JSON CloudWatch logger
│   │       ├── response.mjs         # HTTP response & CORS helpers
│   │       └── validation.mjs       # Request body & field validation
│   ├── tests/
│   │   └── handlers.test.mjs        # Lambda CRUD & error-handling tests
│   └── package.json
├── infrastructure/
│   ├── bin/app.ts                   # CDK app entrypoint
│   ├── lib/task-manager-stack.ts    # DynamoDB, Lambdas, HTTP API, CloudWatch
│   ├── test/task-manager-stack.test.mjs # CDK CloudFormation assertions
│   ├── cdk.json
│   ├── tsconfig.json
│   └── package.json
├── src/
│   ├── components/
│   │   ├── DashboardStats.jsx
│   │   ├── Sidebar.jsx
│   │   ├── TaskCard.jsx
│   │   ├── TaskFilters.jsx
│   │   ├── TaskForm.jsx
│   │   └── TaskList.jsx
│   ├── services/
│   │   ├── api.js                   # AWS API client + local mock fallback
│   │   └── mockTasks.js
│   ├── test/
│   │   ├── setup.js
│   │   └── App.test.jsx
│   ├── App.jsx
│   ├── App.css
│   ├── index.css
│   └── main.jsx
├── .env.example
├── amplify.yml
├── index.html
├── package.json
├── vite.config.js
└── README.md
```

---

## Local Setup & Testing

### 1. Run Frontend in Local Mock Mode

```bash
npm install
npm run dev
```

When `VITE_API_BASE_URL` is empty, the dashboard runs against a `localStorage`-backed mock store so you can develop and test UI features without deploying to AWS.

### 2. Run All Tests

```bash
# Frontend tests (Vitest + React Testing Library)
npm test

# Backend Lambda unit & error-handling tests
cd backend && npm install && npm test

# Infrastructure CDK template tests
cd infrastructure && npm install && npm run build && npm test
```

---

## AWS Deployment Instructions

### 1. Install AWS CLI

Verify or install AWS CLI v2:
```bash
aws --version
```
If not installed, follow the official [AWS CLI installation guide](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html).

### 2. Configure an Authorized AWS Account

Configure credentials using an IAM user or AWS IAM Identity Center (SSO) with permissions to deploy CloudFormation, IAM, DynamoDB, Lambda, API Gateway, and CloudWatch:
```bash
aws configure
# Verify identity:
aws sts get-caller-identity
```

### 3. Bootstrap AWS CDK (One-Time Per Account/Region)

```bash
cd infrastructure
npm install
npx cdk bootstrap
```

### 4. Deploy Infrastructure

First preview the synthesized CloudFormation template and changes:
```bash
npm run build
npx cdk diff
```

Then deploy the stack (optionally pass `-c alertEmail=you@example.com` to subscribe your email to daily overdue task alerts):
```bash
npx cdk deploy
# Or with daily email alerts:
npx cdk deploy -c alertEmail=you@example.com
```
Note the `ApiUrl` printed in the stack outputs (e.g., `https://abc123.execute-api.us-east-1.amazonaws.com`).

### 5. Build and Deploy the Frontend

#### Option A: Connect Local Frontend to Deployed API
Create a `.env.local` file in the project root:
```bash
cp .env.example .env.local
# Edit .env.local and set VITE_API_BASE_URL=<your-ApiUrl>
```
Then build and preview locally:
```bash
npm run build
npm run preview
```

#### Option B: Deploy via AWS Amplify Hosting
1. Push this repository to GitHub.
2. Open **AWS Amplify Console** -> **Create new app** -> **Host web app**.
3. Connect your GitHub repository; Amplify will automatically detect `amplify.yml`.
4. Add an environment variable `VITE_API_BASE_URL` with your `ApiUrl` from step 4.
5. Deploy and open the generated Amplify URL.

### 6. Test Deployed API Endpoints

Replace `$API_URL` with your `ApiUrl` output:

```bash
# Create a task
curl -s -X POST "$API_URL/tasks" \
  -H "Content-Type: application/json" \
  -d '{"title":"Verify AWS API","description":"Test end-to-end","priority":"HIGH","dueDate":"2027-01-15"}'

# List all tasks
curl -s "$API_URL/tasks"

# Update a task (replace <taskId>)
curl -s -X PUT "$API_URL/tasks/<taskId>" \
  -H "Content-Type: application/json" \
  -d '{"status":"COMPLETED"}'

# Delete a task (replace <taskId>)
curl -s -X DELETE "$API_URL/tasks/<taskId>"
```

### 7. Monitor Using CloudWatch

1. Open **Amazon CloudWatch** -> **Dashboards** -> `AwsTaskManagerStack-Observability`.
2. Inspect **Lambda Invocations**, **Lambda Errors**, **Lambda Duration (Average ms)**, and **API Gateway Requests & Errors**.
3. Open **CloudWatch** -> **Logs** -> **Log groups** to inspect structured JSON logs from each Lambda and API Gateway access logs.
4. Open **CloudWatch** -> **Alarms** to view the 4 error alarms (`CreateTaskErrorAlarm`, `GetTasksErrorAlarm`, `UpdateTaskErrorAlarm`, `DeleteTaskErrorAlarm`).

### 8. Clean Up AWS Resources

To avoid ongoing charges after testing, destroy all CDK-managed resources:
```bash
cd infrastructure
npx cdk destroy
```
If you deployed the frontend to AWS Amplify Hosting, also delete the Amplify app from the Amplify Console.

---

## API Documentation

Base URL: `<ApiUrl>` (from `AwsTaskManagerStack.ApiUrl`)

### `POST /tasks` — Create Task
- **Request Body**:
  ```json
  {
    "title": "Learn AWS",
    "description": "Understand Lambda and DynamoDB",
    "priority": "HIGH",
    "dueDate": "2027-01-15"
  }
  ```
- **Responses**:
  - `201 Created`: `{ "task": { "taskId": "...", "title": "...", "status": "PENDING", ... } }`
  - `400 Bad Request`: `{ "error": "Validation failed.", "details": [...] }`

### `GET /tasks` — List Tasks
- **Optional Query Params**: `?status=PENDING|COMPLETED`, `?priority=LOW|MEDIUM|HIGH`
- **Responses**:
  - `200 OK`: `{ "tasks": [...] }`
  - `400 Bad Request`: Invalid filter parameter

### `PUT /tasks/{taskId}` — Update Task
- **Request Body** (any subset of fields):
  ```json
  {
    "title": "Updated title",
    "status": "COMPLETED",
    "priority": "LOW"
  }
  ```
- **Responses**:
  - `200 OK`: `{ "task": { ... } }`
  - `400 Bad Request`: Missing `taskId` or invalid fields
  - `404 Not Found`: `{ "error": "Task not found: <taskId>" }`

### `DELETE /tasks/{taskId}` — Delete Task
- **Responses**:
  - `200 OK`: `{ "message": "Task deleted.", "taskId": "<taskId>" }`
  - `400 Bad Request`: Missing `taskId`
  - `404 Not Found`: `{ "error": "Task not found: <taskId>" }`

---

## Monitoring & Observability

- **Structured Logging**: Every Lambda outputs single-line JSON logs with `timestamp`, `level`, `message`, `service`, `requestId`, `taskId`, and `durationMs`. Sensitive headers/credentials are never logged.
- **Log Retention**: All Lambda and API Gateway log groups are configured with a 14-day retention policy.
- **CloudWatch Alarms**: An alarm triggers whenever any Lambda records `>= 1` error in a 5-minute window.

---

## Potential AWS Charges

All core services used in this architecture have generous **AWS Free Tier** allowances, and pay-as-you-go pricing is minimal for learning/testing workloads:
- **AWS Lambda**: 1M free requests/month and 400,000 GB-seconds/month.
- **Amazon API Gateway (HTTP API)**: 1M free requests/month for the first 12 months, then ~$1.00 per million requests.
- **Amazon DynamoDB**: 25 GB storage and 25 WCU/RCU free; `PAY_PER_REQUEST` charges only per read/write unit beyond free tier. Note: Point-in-Time Recovery (PITR) incurs a small per-GB/month charge if data is stored.
- **Amazon CloudWatch**: First 3 dashboards (up to 50 metrics) and 10 alarms are free; log ingestion/storage beyond 5 GB/month incurs standard CloudWatch Logs charges.
- **AWS Amplify Hosting**: 1,000 build minutes/month and 15 GB served/month in the Free Tier.

Always run `npx cdk destroy` when finished testing to avoid lingering charges.

---

## Screenshots

> Add screenshots of your deployed Dashboard, CloudWatch Observability Dashboard, and DynamoDB table items here after deployment.

---

## Future Improvements

- Add user authentication and multi-tenant isolation using **Amazon Cognito** + JWT authorizer on API Gateway.
- Replace `Scan` in `GetTasks` with a DynamoDB Global Secondary Index (GSI) on `status` / `userId` for `Query` performance at scale.
- Add SNS email notifications wired to the CloudWatch Error Alarms.
- Add CI/CD GitHub Actions workflow to run tests and `cdk diff` on pull requests.
