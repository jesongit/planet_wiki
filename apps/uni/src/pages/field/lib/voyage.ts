export interface Offer {
  row: number;
  itemId: number;
  name: string;
  qty: number;
  price: number;
  memberId?: number;
  memberName?: string;
  tracked?: boolean;
}
export interface Pool {
  poolId: number;
  kind: 'appearance' | 'furniture';
  setId: number;
  name: string;
  currencyName: string;
  currencyId: number;
  setCost: number;
  poolCost: number;
  offers: Offer[];
}
export interface Voyage { pools: Pool[] }

type Member = Offer & { memberId: number };

export function setMembers(pool: Pool) {
  return pool.offers.filter((item): item is Member => item.memberId !== undefined);
}

// Import only positive marks. A missing mark says nothing about ownership.
export function markedMembers(pool: Pool, marked: (kind: Pool['kind'], id: number) => boolean) {
  return setMembers(pool).filter(item => item.tracked && marked(pool.kind, item.memberId)).map(item => item.memberId);
}

export function exchangePlan(pool: Pool, selected: ReadonlySet<number>) {
  const members = setMembers(pool);
  const remaining = members.filter(item => !selected.has(item.memberId));
  return {
    members,
    other: pool.offers.filter(item => item.memberId === undefined),
    canImport: members.some(item => item.tracked),
    count: remaining.length,
    cost: remaining.reduce((sum, item) => sum + item.price, 0),
  };
}
