import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { loadPlace, savePlace } from "../lib/personal.js";

/** Where a room's message list starts and how it follows new messages:
 *  a message you were sent to (search, links) first, then the place you left
 *  the room, then the first message you haven't seen, else the bottom. While
 *  you're at the bottom it stays there as messages arrive. */
export function useRoomScroll(ws: string, room: string, hasFocus: boolean) {
  const listRef = useRef<HTMLDivElement>(null);
  const stuck = useRef(true);
  const [newHidden, setNewHidden] = useState(false);

  const jumpToNew = () => {
    stuck.current = false;
    listRef.current?.querySelector(".new-divider")?.scrollIntoView({ block: "start" });
  };

  /** Scroll so a message is in view and flash it. */
  const show = (id: string, block: ScrollLogicalPosition = "center") => {
    stuck.current = false;
    requestAnimationFrame(() => {
      const el = listRef.current?.querySelector(`[data-id="${id}"]`);
      el?.scrollIntoView({ block });
      el?.classList.add("focused");
      setTimeout(() => el?.classList.remove("focused"), 1600);
    });
  };

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list || hasFocus) return;
    const place = loadPlace(ws, room);
    const el = place && list.querySelector(`[data-id="${place.id}"]`);
    if (el instanceof HTMLElement) {
      stuck.current = false;
      list.scrollTop = el.offsetTop - list.offsetTop + place!.offset;
      return;
    }
    if (list.querySelector(".new-divider")) jumpToNew();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Leaving the room remembers the message at the top (unless you were at the bottom).
  useEffect(() => {
    const list = listRef.current;
    return () => {
      if (!list) return;
      if (stuck.current) return savePlace(ws, room, null);
      const top = list.scrollTop + list.offsetTop;
      const first = [...list.querySelectorAll<HTMLElement>(":scope > div > [data-id]")].find((m) => m.offsetTop + m.offsetHeight > top);
      savePlace(ws, room, first ? { id: first.dataset.id!, offset: top - first.offsetTop } : null);
    };
  }, [ws, room]);

  // While the "New" line is scrolled out of sight above, offer a way back to it.
  useEffect(() => {
    const list = listRef.current;
    const line = list?.querySelector(".new-divider");
    if (!list || !line) return setNewHidden(false);
    const io = new IntersectionObserver(([e]) => setNewHidden(!e.isIntersecting && e.boundingClientRect.top < (e.rootBounds?.top ?? 0)), { root: list });
    io.observe(line);
    return () => io.disconnect();
  });

  // Stay at the bottom while you're at the bottom: as messages arrive, as a
  // link's card fills in, and as the message box or the window changes size.
  useLayoutEffect(() => {
    const el = listRef.current;
    if (el && stuck.current) el.scrollTop = el.scrollHeight;
  });
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const stay = () => {
      if (stuck.current) el.scrollTop = el.scrollHeight;
    };
    const size = new ResizeObserver(stay);
    size.observe(el);
    const content = new MutationObserver(stay);
    content.observe(el, { childList: true, subtree: true });
    return () => {
      size.disconnect();
      content.disconnect();
    };
  }, []);
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const onScroll = () => (stuck.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40);
    el.addEventListener("scroll", onScroll);
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  return { listRef, stuck, newHidden, jumpToNew, show };
}
