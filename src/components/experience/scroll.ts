/**
 * Connects GSAP's ScrollTrigger (and, on desktop, Lenis smooth scrolling) to the story. Both libraries
 * are imported here on demand, so devices that get the static drawing never download them.
 */
export async function bindScroll({
  smooth,
  onScroll,
}: {
  smooth: boolean;
  onScroll: () => void;
}): Promise<() => void> {
  const [{ gsap }, { ScrollTrigger }] = await Promise.all([
    import('gsap'),
    import('gsap/ScrollTrigger'),
  ]);
  gsap.registerPlugin(ScrollTrigger);
  const trigger = ScrollTrigger.create({
    start: 0,
    end: 'max',
    onUpdate: onScroll,
    onRefresh: onScroll,
  });
  if (!smooth) return () => trigger.kill();

  const { default: Lenis } = await import('lenis');
  // `anchors` keeps in-page links (header navigation) working with smooth scrolling.
  const lenis = new Lenis({ anchors: true, autoRaf: false });
  lenis.on('scroll', ScrollTrigger.update);
  const tick = (seconds: number) => lenis.raf(seconds * 1000);
  gsap.ticker.add(tick);
  gsap.ticker.lagSmoothing(0);

  return () => {
    gsap.ticker.remove(tick);
    gsap.ticker.lagSmoothing(500, 33);
    lenis.destroy();
    trigger.kill();
  };
}
