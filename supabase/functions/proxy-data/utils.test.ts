import { assertEquals } from "https://deno.land/std@0.192.0/testing/asserts.ts";

/**
 * Simulando a lógica de addTenantFilter existente na Edge Function proxy-data
 * para demonstrar a estrutura de testes no Deno (Backend).
 */
export const addTenantFilterMock = (query: any, userTenant: string | null) => {
    if (userTenant) {
        return query.eq('tenant', userTenant)
    }
    return query
}

Deno.test("addTenantFilterMock apply tenant filter if userTenant exists", () => {
    let calledWith: any = null;
    const fakeQueryBuilder = {
        eq: (field: string, value: string) => {
            calledWith = { field, value };
            return fakeQueryBuilder;
        }
    };

    addTenantFilterMock(fakeQueryBuilder, "tenant-123");
    assertEquals(calledWith, { field: "tenant", value: "tenant-123" });
});

Deno.test("addTenantFilterMock ignores filter if userTenant is null", () => {
    let calledWith: any = null;
    const fakeQueryBuilder = {
        eq: (field: string, value: string) => {
            calledWith = { field, value };
            return fakeQueryBuilder;
        }
    };

    addTenantFilterMock(fakeQueryBuilder, null);
    assertEquals(calledWith, null);
});
