import { useEffect, useSyncExternalStore } from "react";
import { getGallery, loadGallery, subscribeGallery } from "./gallery";

/** The live gallery; triggers the one-time manifest load and re-renders when it arrives. */
export function useGallery() {
  useEffect(() => {
    void loadGallery();
  }, []);
  return useSyncExternalStore(subscribeGallery, getGallery, getGallery);
}
