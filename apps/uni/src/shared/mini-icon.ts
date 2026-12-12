// 微信组件不能直接渲染内联 SVG，使用遮罩保留按钮和夜间模式的文字颜色。
export function svgMask(path: string, filled = false, strokeWidth = 1.9) {
  const paint = filled ? 'fill="black"' : `fill="none" stroke="black" stroke-width="${strokeWidth}"`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" ${paint} stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
  return `-webkit-mask: url("data:image/svg+xml,${encodeURIComponent(svg)}") center / contain no-repeat`;
}
