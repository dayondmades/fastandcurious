/**
 * Mutable per-frame screen projection state for Dario Kade's floating nameplate
 * (Chapter 1 only). Updated in RivalCar useFrame with zero React re-renders.
 */
export interface DarioNameplateState {
  active: boolean;
  visible: boolean;
  xPct: number;
  yPct: number;
  opacity: number;
}

export const darioNameplateState: DarioNameplateState = {
  active: false,
  visible: false,
  xPct: 50,
  yPct: 50,
  opacity: 0,
};
