// Small helpers around WebGL2

export function program(gl, vertex, fragment) {
  const made = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(made, shader);
    made[type] = shader;
  }
  gl.linkProgram(made);
  // Asked for at the first use, so that the programs can be made at the same time
  let checked = false;
  const check = () => {
    checked = true;
    if (gl.getProgramParameter(made, gl.LINK_STATUS)) return;
    throw new Error([gl.getShaderInfoLog(made[gl.VERTEX_SHADER]), gl.getShaderInfoLog(made[gl.FRAGMENT_SHADER]), gl.getProgramInfoLog(made)].filter(Boolean).join('\n'));
  };
  const places = {};
  const uniform = (name) => (places[name] ??= gl.getUniformLocation(made, name));
  // Sets every value given: numbers, lists of numbers, matrices
  const set = (values) => {
    for (const [name, value] of Object.entries(values)) {
      const at = uniform(name);
      if (!at) continue;
      if (typeof value === 'number') gl.uniform1f(at, value);
      else if (value.length === 6) gl.uniform3fv(at, value);
      else if (value.length === 16) gl.uniformMatrix4fv(at, false, value);
      else gl[`uniform${value.length}f`](at, ...value);
    }
  };
  // Binds textures from unit 0 up
  const textures = (list) => {
    let unit = 0;
    for (const [name, value] of Object.entries(list)) {
      const all = Array.isArray(value) ? value : [value];
      const at = uniform(name);
      if (at) gl.uniform1iv(at, all.map((_, i) => unit + i));
      for (const texture of all) {
        gl.activeTexture(gl.TEXTURE0 + unit++);
        gl.bindTexture(gl.TEXTURE_2D, texture);
      }
    }
  };
  return { use() {
      if (!checked) check();
      gl.useProgram(made);
    }, uniform, set, textures };
}

export function texture(gl, format, width, height, { filter = gl.LINEAR, levels = 1, wrap = gl.CLAMP_TO_EDGE, compare = false } = {}) {
  const made = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, made);
  gl.texStorage2D(gl.TEXTURE_2D, levels, format, width, height);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  if (compare) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  return made;
}

// Somewhere to draw: colour textures, and a depth texture or buffer
export function target(gl, width, height, colors, { depth, levels = 1, samples = 0, filter } = {}) {
  const framebuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  const buffers = [];
  const buffer = (format, attachment) => {
    const made = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, made);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, width, height);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, attachment, gl.RENDERBUFFER, made);
    buffers.push(made);
  };
  const textures = samples
    ? colors.map((format, i) => buffer(format, gl.COLOR_ATTACHMENT0 + i))
    : colors.map((format, i) => {
        const made = texture(gl, format, width, height, { levels, filter });
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, made, 0);
        return made;
      });
  if (depth === 'buffer') buffer(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT);
  let depthTexture;
  if (depth === 'texture' || depth === 'shadow') {
    const shadow = depth === 'shadow';
    depthTexture = texture(gl, gl.DEPTH_COMPONENT24, width, height, { filter: shadow ? gl.LINEAR : gl.NEAREST, compare: shadow });
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depthTexture, 0);
  }
  gl.drawBuffers(colors.length ? colors.map((_, i) => gl.COLOR_ATTACHMENT0 + i) : [gl.NONE]);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return {
    framebuffer,
    textures,
    depth: depthTexture,
    width,
    height,
    bind() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.viewport(0, 0, width, height);
    },
    discard() {
      gl.deleteFramebuffer(framebuffer);
      textures.forEach((made) => made && gl.deleteTexture(made));
      buffers.forEach((made) => gl.deleteRenderbuffer(made));
      if (depthTexture) gl.deleteTexture(depthTexture);
    },
  };
}

// lists: [data, size, options], one for each attribute, in order of location
export function vertices(gl, lists, index) {
  const array = gl.createVertexArray();
  gl.bindVertexArray(array);
  const buffers = lists.map(([data, size, { type = gl.FLOAT, normalized = false, stride = 0 } = {}], location) => {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, type, normalized, stride, 0);
    return buffer;
  });
  let list;
  if (index) {
    list = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, list);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
  }
  gl.bindVertexArray(null);
  return { array, buffers, index: list };
}
