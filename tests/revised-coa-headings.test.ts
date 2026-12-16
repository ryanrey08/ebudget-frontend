import { describe, expect, it } from "vitest";
import { classificationOptions, groupOptions, lineHeadingOptions } from "@/features/appropriations/components/revised-coa/headings";
import { rcaPath, type RcaTreeNode } from "@/features/appropriations/types/revisedCoa";

const node = (id: number, parent_id: number | null, level: RcaTreeNode["level"], uacs_code: string | null, name: string, account_type_id = 5): RcaTreeNode => ({
  id,
  parent_id,
  level,
  uacs_code,
  name,
  account_type_id,
  code: String(id),
  level_label: null,
  is_heading: level !== null && level < 4,
  status: null,
  is_active: true,
  sort_order: id,
  assignable: level === 4,
});

const tree = [
  node(9, null, 1, "10000000", "Assets", 1),
  node(1, null, 1, "50000000", "Expenses"),
  node(2, 1, 2, "50200000", "MOOE"),
  node(3, 2, 3, "50201000", "Traveling Expenses"),
  node(4, 3, 4, "50201010", "Traveling Expenses - Local"),
  node(11, null, null, null, "Entered by hand"),
];

describe("Revised COA heading options", () => {
  it("lists classifications by account type and groups under their sub-class", () => {
    expect(classificationOptions(tree)).toEqual([
      { value: "1", label: "Assets" },
      { value: "5", label: "Expenses" },
    ]);
    expect(groupOptions(tree, 5)).toEqual([{ value: "3", label: "MOOE › Traveling Expenses" }]);
    expect(groupOptions(tree, 1)).toEqual([]);
  });

  it("filters lines by the UACS code of a classification or sub-class", () => {
    expect(lineHeadingOptions(tree)).toEqual([
      { value: "10000000", label: "Assets" },
      { value: "50000000", label: "Expenses" },
      { value: "50200000", label: "Expenses › MOOE" },
    ]);
  });

  it("shows only the headings an account has", () => {
    expect(rcaPath({ account_type: { name: "Expenses" }, sub_class: "MOOE", group_name: null })).toBe("Expenses › MOOE");
    expect(rcaPath({ account_type: { name: null }, sub_class: null, group_name: null })).toBe("");
  });
});
