export const SPEECH_PACK_SCHEMA_VERSION = 1;
export const MAX_SPEECH_BYTES = 64 * 1024;
export const MAX_SPEECH_SCENES = 32;
export const MAX_SPEECH_LINES = 64;

const SCENE_PATTERN = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
const CONDITION_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_]{0,31}$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function onlyKeys(value, allowed, label) {
  if (!isRecord(value) || Object.keys(value).some((key) => !allowed.includes(key))) {
    throw new Error(`${label}包含无效字段`);
  }
}

export function validSpeechOutfitId(id) {
  return typeof id === 'string' && id !== 'classic' && id.length <= 48
    && /^[a-z0-9-]+$/.test(id);
}

export function speechPackFileName(id, version) {
  return `${id}-${version}.json`;
}

export function validateSpeechPack(value) {
  onlyKeys(value, ['schemaVersion', 'scenes'], '台词包');
  if (value.schemaVersion !== SPEECH_PACK_SCHEMA_VERSION) {
    throw new Error('不支持的台词包 schemaVersion');
  }
  if (!Array.isArray(value.scenes) || value.scenes.length < 1 || value.scenes.length > MAX_SPEECH_SCENES) {
    throw new Error(`台词包 scenes 数量须为 1～${MAX_SPEECH_SCENES}`);
  }
  const seen = new Set();
  for (const scene of value.scenes) {
    onlyKeys(scene, ['scene', 'priority', 'cooldownSec', 'lines', 'condition', 'durationSec'], '台词场景');
    if (typeof scene.scene !== 'string' || !SCENE_PATTERN.test(scene.scene) || seen.has(scene.scene)) {
      throw new Error(`场景 id 无效或重复：${String(scene.scene)}`);
    }
    seen.add(scene.scene);
    if (!Number.isInteger(scene.priority) || scene.priority < 0 || scene.priority > 1000) {
      throw new Error(`场景 ${scene.scene} 的 priority 须为 0～1000 整数`);
    }
    if (!Number.isFinite(scene.cooldownSec) || scene.cooldownSec < 0 || scene.cooldownSec > 86400) {
      throw new Error(`场景 ${scene.scene} 的 cooldownSec 无效`);
    }
    if (scene.durationSec !== undefined
      && (!Number.isFinite(scene.durationSec) || scene.durationSec < 0.5 || scene.durationSec > 30)) {
      throw new Error(`场景 ${scene.scene} 的 durationSec 须为 0.5～30 秒`);
    }
    if (!Array.isArray(scene.lines) || scene.lines.length < 1 || scene.lines.length > MAX_SPEECH_LINES) {
      throw new Error(`场景 ${scene.scene} 的 lines 数量须为 1～${MAX_SPEECH_LINES}`);
    }
    let totalWeight = 0;
    for (const line of scene.lines) {
      onlyKeys(line, ['text', 'weight'], `场景 ${scene.scene} 的台词`);
      if (typeof line.text !== 'string' || !line.text.trim() || [...line.text].length > 120 || CONTROL_CHARS.test(line.text)) {
        throw new Error(`场景 ${scene.scene} 的台词文本为空、超长或含控制字符`);
      }
      if (line.weight !== undefined && (!Number.isFinite(line.weight) || line.weight < 0 || line.weight > 1000)) {
        throw new Error(`场景 ${scene.scene} 的台词 weight 须为 0～1000`);
      }
      totalWeight += line.weight ?? 1;
    }
    if (totalWeight <= 0) throw new Error(`场景 ${scene.scene} 的台词权重总和须大于 0`);

    if (scene.condition !== undefined) {
      if (!isRecord(scene.condition) || Object.keys(scene.condition).length > 8) {
        throw new Error(`场景 ${scene.scene} 的 condition 须为最多 8 个键值的对象`);
      }
      for (const [key, expected] of Object.entries(scene.condition)) {
        const okType = (typeof expected === 'string' && expected.length <= 64)
          || (typeof expected === 'number' && Number.isFinite(expected))
          || typeof expected === 'boolean';
        if (!CONDITION_KEY_PATTERN.test(key) || !okType) {
          throw new Error(`场景 ${scene.scene} 的 condition 键值无效：${key}`);
        }
      }
    }
  }
  return value;
}

export function parseSpeechPackBytes(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 2 || bytes.byteLength > MAX_SPEECH_BYTES) {
    throw new Error('台词包文件大小无效');
  }
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  return validateSpeechPack(JSON.parse(text));
}
