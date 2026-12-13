import { useEffect, useState } from "react";
import { loadBookings, onProChange } from "@/services/pro";

/** The professional's bookings, re-read whenever any part of the screen changes one. Client only. */
export function useBookings() {
  const [list, setList] = useState(loadBookings);
  useEffect(() => onProChange(() => setList(loadBookings())), []);
  return list;
}
