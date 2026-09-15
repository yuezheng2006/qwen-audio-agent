import { AnimatePresence, motion, useReducedMotion } from 'motion/react'

/** Staggered list entrance from React Bits AnimatedList, without global keyboard capture. */
export function HistoryList({ items, children }) {
  const reduceMotion = useReducedMotion()

  return (
    <div className="studio-history-list">
      <AnimatePresence initial={false}>
        {items.map((item, index) => (
          <motion.article
            key={item.id}
            className="studio-history-item"
            initial={reduceMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: 0.2, delay: Math.min(index, 5) * 0.04, ease: [0.2, 0, 0, 1] }}
          >
            {children(item)}
          </motion.article>
        ))}
      </AnimatePresence>
    </div>
  )
}
