export type Kind = 'weekly' | 'home' | 'hygiene' | 'other';
export type Member = { user_id: string; display_name: string };
export type List = { id: string; name: string; emoji: string; kind: Kind; created_by: string | null; created_at: string };
export type Item = {
  id: string; list_id: string; name: string; qty: number; unit: string; category: string;
  checked: boolean; added_by: string | null; source: 'app' | 'api'; created_at: string;
};
export type Bought = { name: string; unit: string; category: string; kind: Kind };
export type NewItem = { name: string; qty: number; unit: string; category: string };
export type Data = { me: string; inviteCode: string; members: Member[]; lists: List[]; items: Item[]; history: Bought[] };
