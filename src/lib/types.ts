export type TableStatus = "FREE" | "HELD" | "OCCUPIED" | "LOCKED";
export type PartyStatus = "WAITING" | "NOTIFIED" | "SEATED" | "NO_SHOW" | "CANCELLED";

export type LayoutDTO = {
  id: string;
  name: string;
  isActive: boolean;
  gridSize: number;
  doorX: number | null;
  doorY: number | null;
  doorRotation: number | null;
  createdAt: string;
  updatedAt: string;
  _count?: { tables: number };
};

export type TableDTO = {
  id: string;
  layoutId: string;
  code: string;
  minCap: number;
  maxCap: number;
  zone: string;
  movable: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  shape: "rect" | "round";
  status: TableStatus;
};

export type ComboMemberDTO = { id: string; comboId: string; tableId: string };

export type ComboDTO = {
  id: string;
  name: string;
  effectiveCap: number;
  setupMinutes: number;
  isActive: boolean;
  members: ComboMemberDTO[];
};

export type AssignmentDTO = {
  id: string;
  partyId: string;
  tableId: string | null;
  comboId: string | null;
  seatedAt: string;
  releasedAt: string | null;
  party: PartyDTO;
};

export type PartyDTO = {
  id: string;
  publicId: string;
  name: string;
  phone: string;
  size: number;
  preference: string | null;
  note: string | null;
  status: PartyStatus;
  joinedAt: string;
  notifiedAt: string | null;
  seatedAt: string | null;
  releasedAt: string | null;
  quotedMins: number;
  noShowCount: number;
  heldTableId: string | null;
  heldComboId: string | null;
};

export type QueuedPartyDTO = PartyDTO & {
  waitedMins: number;
  starved: boolean;
  bucket: "1-2" | "3-4" | "5-6" | "7+";
};

export type FloorResponse = {
  layout: LayoutDTO;
  tables: TableDTO[];
  combos: ComboDTO[];
  assignments: AssignmentDTO[];
  /** False when NOTIFY_DRIVER is unset/mock — guests aren't really being texted. */
  liveNotify: boolean;
};

export type Unit =
  | { kind: "table"; id: string; label: string; cap: number; setupMinutes: 0; zone: string }
  | { kind: "combo"; id: string; label: string; cap: number; setupMinutes: number; zone: string };

export type ScoredUnit = { unit: Unit; score: number; reason: string };
