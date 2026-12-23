export const MAX_MODEL_BYTES = 4 * 1024 * 1024;

// Submission checks run without the engine submodule. Keep these bounds in
// sync with OutfitPerformance, which also guards locally installed models.
function checkPerformance(config, expression, model, body) {
  if (config === undefined) return;
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('装扮表情配置无效');
  for (const pair of [config.offset, config.eyeOffset]) {
    if (pair !== undefined && !(Array.isArray(pair) && pair.length === 2 &&
        pair.every((n) => Number.isFinite(n) && Math.abs(n) <= 64))) throw new Error('装扮表情偏移应为 ±64 以内的坐标对');
  }
  const steps = config.cycle;
  if (steps === undefined) return;
  const faces = ['auto', 'idleSmile', 'surprise', 'tearful', 'angry', 'halloween'];
  if (expression === 'custom') faces.push('custom');
  if (!Array.isArray(steps) || steps.length < 2 || steps.length > 24 ||
      steps.some((step) => !faces.includes(step?.face) || !Number.isFinite(step.seconds) ||
        step.seconds < .05 || step.seconds > 60)) throw new Error('表情轮换需要 2～24 步，每步须指定有效表情和 0.05～60 秒的时长');
  const poses = steps.map((step) => step.pose).filter((pose) => pose !== undefined);
  if (!poses.length) return;
  const child = (node, name) => node?.children?.map((i) => model.nodes[i]).find((n) => n?.name === name);
  const paws = child(child(body, 'sleeves'), 'standingPaws');
  const prop = child(body, 'heldProp');
  const names = (node) => model.meshes?.[node?.mesh]?.extras?.targetNames ?? [];
  if (!paws || !prop || !names(paws).includes('seated') || steps[0].pose || steps.at(-1).pose ||
      poses.some((name) => typeof name !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_]{0,31}$/.test(name) ||
        name === 'seated' || !(names(paws).includes(name) || names(prop).includes(name)))) {
    throw new Error('专属动作首尾应为静止姿势，中间只可引用持物双爪或道具的非 seated 形变');
  }
}

export function inspectOutfitGlb(bytes) {
  if (bytes.byteLength < 32 || bytes.byteLength > MAX_MODEL_BYTES) {
    throw new Error('GLB 文件必须小于或等于 4 MiB');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const word = (offset) => view.getUint32(offset, true);
  const jsonLength = word(12);
  const bin = 20 + jsonLength;
  if (word(0) !== 0x46546c67 || word(4) !== 2 || word(8) !== bytes.byteLength
    || word(16) !== 0x4e4f534a || jsonLength % 4 !== 0 || bin + 8 >= bytes.byteLength
    || word(bin + 4) !== 0x004e4942 || word(bin) % 4 !== 0 || word(bin) !== bytes.byteLength - bin - 8) {
    throw new Error('需要包含 JSON 和 BIN 区块的 GLB 2.0 文件');
  }
  const model = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(20, bin)));
  if (model?.asset?.version !== '2.0' || model.asset.minVersion && model.asset.minVersion !== '2.0'
    || model.buffers?.length !== 1 || !Number.isInteger(model.buffers[0]?.byteLength)
    || model.buffers[0].byteLength <= 0 || word(bin) - model.buffers[0].byteLength > 3
    || model.buffers[0].byteLength > word(bin) || model.skins || model.animations) {
    throw new Error('仅支持单缓冲区、无骨骼及无动画的 GLB 2.0 文件');
  }
  const pending = [model];
  while (pending.length) {
    const value = pending.pop();
    if (value === null || typeof value !== 'object') continue;
    if (Object.hasOwn(value, 'uri')) throw new Error('模型资源必须全部内嵌');
    if (value.extensions && Object.keys(value.extensions).some((name) => name !== 'KHR_materials_unlit')) {
      throw new Error('模型含有不支持的 glTF 扩展');
    }
    for (const child of Object.values(value)) if (child && typeof child === 'object') pending.push(child);
  }
  for (const extensions of [model.extensionsUsed ?? [], model.extensionsRequired ?? []]) {
    if (!Array.isArray(extensions) || extensions.some((item) => item !== 'KHR_materials_unlit')) {
      throw new Error('模型含有不支持的 glTF 扩展');
    }
  }
  if (model.images?.some((image) => !Number.isInteger(image.bufferView) || !['image/png', 'image/jpeg'].includes(image.mimeType))) {
    throw new Error('只支持内嵌 PNG 或 JPEG 纹理');
  }
  const roots = model.scenes?.[model.scene ?? 0]?.nodes;
  const nodes = model.nodes;
  if (!Array.isArray(roots) || !roots.length || roots.length > 2 || !Array.isArray(nodes) || nodes.length > 256) {
    throw new Error('模型必须使用 head 和/或 body 场景根挂点，最多 256 个节点');
  }
  const names = roots.map((index) => nodes[index]?.name);
  if (new Set(names).size !== roots.length || names.some((name) => !['head', 'body'].includes(name))) {
    throw new Error('每个挂点只能有一个同名的场景根节点');
  }
  const head = roots.find((index) => nodes[index].name === 'head');
  const expression = nodes[head]?.extras?.hachiwareExpression;
  const body = roots.find((index) => nodes[index].name === 'body');
  checkPerformance(nodes[head]?.extras?.hachiwarePerformance, expression, model, nodes[body]);
  if (expression === 'custom') {
    const swatches = (nodes[head].children ?? []).map((i) => nodes[i]).filter((node) => node?.name === 'faceAtlas');
    const parts = model.meshes?.[swatches[0]?.mesh]?.primitives;
    const material = model.materials?.[parts?.[0]?.material];
    const texture = model.textures?.[material?.pbrMetallicRoughness?.baseColorTexture?.index];
    const image = model.images?.[texture?.source];
    const buffer = model.bufferViews?.[image?.bufferView];
    const start = bin + 8 + (buffer?.byteOffset ?? 0);
    if (swatches.length !== 1 || swatches[0].children?.length || parts?.length !== 1 ||
        !material?.extensions?.KHR_materials_unlit || image?.mimeType !== 'image/png' ||
        !buffer || !Number.isSafeInteger(start) || start < bin + 8 || buffer.byteLength < 26 ||
        start + 26 > bytes.byteLength || view.getUint32(start) !== 0x89504e47 ||
        !view.getUint32(start + 16) || view.getUint32(start + 16) !== view.getUint32(start + 20) || view.getUint32(start + 16) > 2048 ||
        view.getUint8(start + 25) !== 6) {
      throw new Error('custom 表情需要 head 下的 faceAtlas 无光照网格和内嵌 RGBA 正方形 PNG（最大 2048 像素）');
    }
  }
  const visited = new Set();
  let vertices = 0;
  let primitives = 0;
  for (const root of roots) {
    const stack = [root];
    const before = primitives;
    while (stack.length) {
      const index = stack.pop();
      const node = nodes[index];
      if (!node || visited.has(index)) throw new Error('模型节点树无效');
      visited.add(index);
      if (index !== head && (node.extras?.hachiwareExpression !== undefined || node.extras?.hachiwarePerformance !== undefined)) {
        throw new Error('请将 hachiwareExpression 和 hachiwarePerformance 写入 head 根节点的 extras');
      }
      for (const child of node.children ?? []) stack.push(child);
      if (node.mesh === undefined) continue;
      const parts = model.meshes?.[node.mesh]?.primitives;
      if (!Array.isArray(parts) || !parts.length) throw new Error('网格缺少几何数据');
      for (const part of parts) {
        const count = model.accessors?.[part.attributes?.POSITION]?.count;
        if (!Number.isInteger(count) || count < 3 || (part.mode ?? 4) !== 4) throw new Error('仅支持三角形网格');
        vertices += count;
        primitives++;
      }
    }
    if (primitives === before) throw new Error('挂点内必须包含至少一个网格');
  }
  if (vertices > 160_000 || primitives > 160) throw new Error('网格超出 160,000 顶点或 160 个图元');
  return { anchors: names, vertices, expression };
}
