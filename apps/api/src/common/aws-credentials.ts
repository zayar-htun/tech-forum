/**
 * Picks the AWS keys for one service, so SES and S3 can use different IAM users.
 *
 *   awsCredentials('SES') → SES_ACCESS_KEY_ID / SES_SECRET_ACCESS_KEY
 *   awsCredentials('S3')  → S3_ACCESS_KEY_ID  / S3_SECRET_ACCESS_KEY
 *
 * If a service's keys are not set, returns undefined and the AWS SDK falls back to its
 * normal lookup (AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY, or the server's IAM role on AWS).
 */
export function awsCredentials(prefix: 'SES' | 'S3') {
  const accessKeyId = process.env[`${prefix}_ACCESS_KEY_ID`]?.trim();
  const secretAccessKey = process.env[`${prefix}_SECRET_ACCESS_KEY`]?.trim();
  if (accessKeyId && secretAccessKey) return { accessKeyId, secretAccessKey };
  if (accessKeyId || secretAccessKey) {
    throw new Error(`Set both ${prefix}_ACCESS_KEY_ID and ${prefix}_SECRET_ACCESS_KEY in .env (only one is set)`);
  }
  return undefined;
}