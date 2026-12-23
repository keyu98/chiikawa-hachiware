import { createHash } from 'node:crypto';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import validator from 'gltf-validator';
import { inspectOutfitGlb, MAX_MODEL_BYTES } from '../assets/outfit-glb.mjs';

export const MAX_METADATA_BYTES = 8192;
export const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

export async function readBounded(path, limit) {
  const file = await open(path, 'r');
  try {
    const { size } = await file.stat();
    if (size > limit) throw new Error(`文件过大：${path}`);
    const bytes = Buffer.alloc(size + 1);
    const { bytesRead } = await file.read(bytes, 0, bytes.length, 0);
    if (bytesRead !== size) throw new Error(`读取时文件已变更：${path}`);
    return bytes.subarray(0, size);
  } finally {
    await file.close();
  }
}

export function checkText(value, max) {
  return typeof value === 'string' && value === value.trim() && value.length > 0
    && [...value].length <= max && !/\p{C}/u.test(value);
}

export function validTags(tags) {
  return Array.isArray(tags) && tags.length <= 8 && new Set(tags).size === tags.length
    && tags.every((tag) => checkText(tag, 24));
}

export async function validateModel(bytes) {
  const info = inspectOutfitGlb(bytes);
  if (info.expression !== undefined && !['idleSmile', 'surprise', 'tearful', 'angry', 'halloween', 'custom'].includes(info.expression)) {
    throw new Error('head.extras.hachiwareExpression 须为 idleSmile、surprise、tearful、angry、halloween 或 custom');
  }
  const report = await validator.validateBytes(new Uint8Array(bytes), {
    maxIssues: 32,
    externalResourceFunction: async () => { throw new Error('外部资源不可用'); },
  });
  if (report.issues.numErrors) {
    throw new Error(report.issues.messages.filter(({ severity }) => severity === 0)
      .map(({ message, pointer }) => `${pointer ?? '/'} ${message}`).join('\n'));
  }
  for (const resource of report.info?.resources ?? []) {
    if (resource.image && Math.max(resource.image.width, resource.image.height) > 2048) {
      throw new Error('纹理尺寸必须小于或等于 2048×2048');
    }
  }
  return info;
}

export async function validateSubmission(raw, model, expectedId, expectedVersion) {
  if (raw.length > MAX_METADATA_BYTES || model.length > MAX_MODEL_BYTES) throw new Error('投稿文件过大');
  const entry = JSON.parse(raw);
  const allowed = ['id', 'version', 'rigVersion', 'name', 'author', 'tags', 'assetSource', 'license', 'bytes', 'sha256'];
  if (!entry || Object.keys(entry).length !== allowed.length || Object.keys(entry).some((key) => !allowed.includes(key))
    || !/^community-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.id) || entry.id.length > 48
    || (expectedId !== undefined && entry.id !== expectedId)
    || (expectedVersion !== undefined && entry.version !== expectedVersion)
    || !Number.isSafeInteger(entry.version) || entry.version < 1 || entry.version > 0xffffffff
    || entry.rigVersion !== 1 || !checkText(entry.name, 48) || !checkText(entry.author, 64)
    || !validTags(entry.tags) || !checkText(entry.assetSource, 320) || !checkText(entry.license, 320)
    || entry.bytes !== model.length || entry.sha256 !== digest(model)) {
    throw new Error('元数据无效，或模型与记录的大小和 SHA-256 不符');
  }
  const info = await validateModel(model);
  return { entry, info, raw, model, confirmation: digest(raw) };
}

export async function readSubmission(directory) {
  const [raw, model] = await Promise.all([
    readBounded(join(directory, 'outfit.json'), MAX_METADATA_BYTES),
    readBounded(join(directory, 'model.glb'), MAX_MODEL_BYTES),
  ]);
  return validateSubmission(raw, model);
}
