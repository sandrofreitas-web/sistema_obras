import { ItemProjeto } from '../types';

/**
 * Retorna true quando o item participa ativamente da composição física e do preço da obra.
 * Itens devolvidos ou substituídos permanecem apenas no histórico de auditoria, fora da composição e com R$ 0,00.
 */
export function isItemActiveInComposition(item: ItemProjeto): boolean {
  return item.statusItem !== 'devolvido' && item.statusItem !== 'substituido';
}

export function getActiveCompositionItems(items: ItemProjeto[] | undefined | null): ItemProjeto[] {
  return (items || []).filter(isItemActiveInComposition);
}

export function getItemEffectiveTotal(item: ItemProjeto): number {
  return isItemActiveInComposition(item) ? Number(item.precoTotal || 0) : 0;
}
