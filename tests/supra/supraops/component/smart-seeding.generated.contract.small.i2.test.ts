import { describe, expect, it } from "vitest";
import { planSmartSeed } from "../../../../src/supra/suprareg/core/seedMechanism";
describe("smart seeding one table #7827", () => {
  it("preserves operator, updates unmodified, deletes removed unmodified", () => {
    const plan = planSmartSeed(
      [{id:"a",hash:"2"},{id:"b",hash:"2"},{id:"new",hash:"1"}],
      [
        {id:"a",hash:"1",seedHash:"1",operatorModified:false},
        {id:"b",hash:"op",seedHash:"1",operatorModified:true},
        {id:"gone",hash:"1",seedHash:"1",operatorModified:false},
        {id:"gone-op",hash:"op",seedHash:"1",operatorModified:true},
        {id:"mine",hash:"op",seedHash:null,operatorModified:false},
      ]);
    expect(plan).toEqual({insert:["new"],update:["a"],delete:["gone"],preserve:["b","gone-op","mine"]});
  });
});
