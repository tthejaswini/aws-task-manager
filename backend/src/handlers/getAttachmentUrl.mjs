import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl as defaultGetSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createLogger } from '../lib/logger.mjs';
import { errorResponse, jsonResponse } from '../lib/response.mjs';
import { parseJsonBody } from '../lib/validation.mjs';

const defaultS3Client = new S3Client({});
const URL_TTL_SECONDS = 300; // 5 minutes

function sanitizeFilename(filename) {
  return filename.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100);
}

export function createHandler(deps = {}) {
  const s3Client = deps.s3Client || defaultS3Client;
  const signUrl = deps.getSignedUrl || defaultGetSignedUrl;
  const getBucketName = deps.getBucketName || (() => process.env.ATTACHMENTS_BUCKET_NAME);

  return async function handler(event) {
    const startTime = Date.now();
    const logger = createLogger('GetAttachmentUrl', event?.requestContext);
    const method = event?.requestContext?.http?.method || event?.httpMethod || 'POST';
    const taskId = event?.pathParameters?.taskId?.trim();

    logger.info('Request received', { method, taskId });

    if (!taskId) {
      return errorResponse(400, 'taskId path parameter is required.');
    }

    const bucketName = getBucketName();
    if (!bucketName) {
      logger.error('ATTACHMENTS_BUCKET_NAME is not configured');
      return errorResponse(500, 'Attachments storage is not configured.');
    }

    try {
      if (method === 'GET') {
        const key = event?.queryStringParameters?.key?.trim();
        if (!key || !key.startsWith(`tasks/${taskId}/`)) {
          return errorResponse(400, 'Valid attachment key for this taskId is required.');
        }

        const downloadUrl = await signUrl(
          s3Client,
          new GetObjectCommand({ Bucket: bucketName, Key: key }),
          { expiresIn: URL_TTL_SECONDS },
        );

        logger.info('Generated download pre-signed URL', {
          taskId,
          durationMs: Date.now() - startTime,
        });

        return jsonResponse(200, { downloadUrl, expiresIn: URL_TTL_SECONDS });
      }

      // POST: generate pre-signed upload URL
      const parsed = parseJsonBody(event?.body);
      if (parsed.error) {
        return errorResponse(400, parsed.error);
      }

      const { fileName, contentType } = parsed.value;
      if (typeof fileName !== 'string' || !fileName.trim()) {
        return errorResponse(400, 'fileName is required.');
      }

      const safeName = sanitizeFilename(fileName.trim());
      const attachmentKey = `tasks/${taskId}/${Date.now()}-${safeName}`;
      const mimeType = typeof contentType === 'string' && contentType.trim()
        ? contentType.trim()
        : 'application/octet-stream';

      const uploadUrl = await signUrl(
        s3Client,
        new PutObjectCommand({
          Bucket: bucketName,
          Key: attachmentKey,
          ContentType: mimeType,
        }),
        { expiresIn: URL_TTL_SECONDS },
      );

      logger.info('Generated upload pre-signed URL', {
        taskId,
        attachmentKey,
        durationMs: Date.now() - startTime,
      });

      return jsonResponse(200, {
        uploadUrl,
        attachmentKey,
        fileName: safeName,
        expiresIn: URL_TTL_SECONDS,
      });
    } catch (error) {
      logger.error('Failed to generate pre-signed URL', {
        taskId,
        errorName: error.name,
        errorMessage: error.message,
        durationMs: Date.now() - startTime,
      });
      return errorResponse(500, 'Failed to generate pre-signed URL.');
    }
  };
}

export const handler = createHandler();
