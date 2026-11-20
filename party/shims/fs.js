import schema from '../../server/schema.sql?raw';
export const mkdirSync = () => {};
export const readFileSync = () => schema;
export const existsSync = () => false;
export default { mkdirSync, readFileSync, existsSync };
