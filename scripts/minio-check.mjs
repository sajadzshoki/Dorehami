#!/usr/bin/env node
/**
 * Verify the private media bucket on a live MinIO deployment.
 *
 *   docker compose -f compose.yaml -f compose.prod.yaml run --rm \
 *     --entrypoint node app scripts/minio-check.mjs --create
 *
 * `--create` is for first boot; without it a missing bucket is a failure. The
 * check never prints credentials. "Private" means the bucket has no anonymous
 * bucket policy: object access is only through the application's authenticated
 * requests or its short-lived signed URLs.
 */
import { Client } from 'minio'

const args = new Set(process.argv.slice(2))
const endpoint = process.env.MINIO_ENDPOINT
const port = Number(process.env.MINIO_PORT ?? 9000)
const bucket = process.env.MINIO_BUCKET ?? 'dorehami-media'
const accessKey = process.env.MINIO_ACCESS_KEY
const secretKey = process.env.MINIO_SECRET_KEY

if (!endpoint || !accessKey || !secretKey) {
  console.error('minio-check: MINIO_ENDPOINT, MINIO_ACCESS_KEY and MINIO_SECRET_KEY are required')
  process.exit(1)
}

const client = new Client({
  endPoint: endpoint,
  port,
  useSSL: process.env.MINIO_USE_SSL === 'true',
  accessKey,
  secretKey,
})

let failed = false
function record(name, ok, detail) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
  if (!ok) failed = true
}

try {
  const exists = await client.bucketExists(bucket)
  record('bucket exists', exists || args.has('--create'), bucket)
  if (!exists && args.has('--create')) {
    await client.makeBucket(bucket)
    console.log(`PASS  bucket created — ${bucket}`)
  } else if (!exists) {
    console.error('minio-check: bucket is missing; rerun with --create on first boot')
    process.exit(1)
  }

  let policy = null
  try {
    policy = await client.getBucketPolicy(bucket)
  } catch (error) {
    const code = error?.code ?? error?.name ?? ''
    // MinIO returns NoSuchBucketPolicy for the normal, private case.
    if (!/NoSuchBucketPolicy|NoSuchPolicy/i.test(String(code))) throw error
  }
  record(
    'bucket has no anonymous policy (private)',
    !policy || policy.trim() === '',
    policy ? 'a bucket policy is attached; review it before launch' : 'no policy',
  )
} catch (error) {
  console.error(`minio-check: ${error instanceof Error ? error.message : String(error)}`)
  failed = true
}

process.exit(failed ? 1 : 0)
