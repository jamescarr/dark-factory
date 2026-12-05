import { newNode, type FactoryGraph, type NodeKind, type Port } from '../src/sim/graph';

/**
 * A layout from short strings. Parts: `id:kind` (kind defaults to the id), or `[spec, options]`
 * to override the new part's defaults. Wires: `from>to` or `from.port>to`.
 */
export function build(parts: (string | [string, object])[], wires: string[]): FactoryGraph {
  return {
    nodes: parts.map((part, i) => {
      const [spec, options] = typeof part === 'string' ? [part, {}] : part;
      const [id, kind = id] = spec.split(':') as [string, string?];
      return Object.assign(newNode(kind as NodeKind, id, i * 9, 0), options);
    }),
    wires: wires.map(w => {
      const [src, to] = w.split('>') as [string, string];
      const [from, port = 'out'] = src.split('.') as [string, string?];
      return { from, port: port as Port, to };
    }),
  };
}
