import type { RcaTreeNode } from "../../types/revisedCoa";

/** Select options built from the Revised COA tree (eNGAS's headings; nothing is listed here by hand). */
export interface HeadingOption {
  value: string;
  label: string;
}

/** The classifications (level 1), by account type id: what `account_type_id` filters on. */
export function classificationOptions(tree: RcaTreeNode[]): HeadingOption[] {
  return tree.filter((n) => n.level === 1).map((n) => ({ value: String(n.account_type_id), label: n.name }));
}

/** The groups (level 3), by account id for `parent_id`, under their sub-class; of one classification when given. */
export function groupOptions(tree: RcaTreeNode[], accountTypeId?: number): HeadingOption[] {
  const byId = new Map(tree.map((n) => [n.id, n]));
  return tree
    .filter((n) => n.level === 3 && (!accountTypeId || n.account_type_id === accountTypeId))
    .map((n) => {
      const subClass = n.parent_id === null ? undefined : byId.get(n.parent_id);
      return { value: String(n.id), label: subClass ? `${subClass.name} › ${n.name}` : n.name };
    });
}

/** Classifications and the sub-classes under each, by UACS code: what `rca_heading` filters lines on. */
export function lineHeadingOptions(tree: RcaTreeNode[]): HeadingOption[] {
  const byId = new Map(tree.map((n) => [n.id, n]));
  return tree
    .filter((n) => (n.level === 1 || n.level === 2) && n.uacs_code)
    .map((n) => {
      const parent = n.level === 2 && n.parent_id !== null ? byId.get(n.parent_id) : undefined;
      return { value: n.uacs_code!, label: parent ? `${parent.name} › ${n.name}` : n.name };
    });
}
