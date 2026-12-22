/** What the person is doing, as the picture feels it. Read on every frame, so it is not state. */
export const wind = { scroll: 0, gust: 0 };

export const setScroll = (y: number) => {
  wind.scroll = y;
};

/** A push of wind in the direction of travel, such as moving to the next day. */
export const blow = (direction: -1 | 1) => {
  wind.gust = direction;
};
