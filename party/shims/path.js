export const join = (...a) => a.join('/'); export const dirname = (p) => p.split('/').slice(0, -1).join('/') || '/';
export default { join, dirname };
