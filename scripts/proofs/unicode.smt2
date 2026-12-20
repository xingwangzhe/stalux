(set-logic QF_LIA)
; x is an arbitrary witness. done describes membership at x in closed runs.
(declare-const x Int)
(declare-const s Int)
(declare-const e Int)
(declare-const p Int)
(declare-const done Bool)
(declare-const count Int)
(declare-const n Int)
(define-fun containsX ((a Int) (b Int)) Bool (<= a x b))
(define-fun invariant ((a Int) (b Int) (closed Bool) (k Int) (size Int)) Bool
  (and (<= 0 a b 1114111)
       (=> closed (< (+ x 1) a))
       (<= 0 k) (< k size)))
(assert (<= 0 p 1114111))

; Singleton initialization
(push)
(assert (not (and (invariant p p false 0 1) (= (containsX p p) (= x p)))))
(check-sat)
(pop)

(assert (invariant s e done count n))
(define-fun seen () Bool (or done (containsX s e)))
; Final flush appends one last run without overlap or adjacency.
(push)
(assert (not (and (<= 1 (+ count 1) n)
                  (=> done (< (+ x 1) s))
                  (not (and done (containsX s e))))))
(check-sat)
(pop)

; Transition: changing the guard must yield a concrete counterexample.
(assert (< e p))
(define-fun flush () Bool (distinct p (+ e 1)))
(define-fun nextStart () Int (ite flush p s))
(define-fun nextDone () Bool (ite flush seen done))
(define-fun nextCount () Int (ite flush (+ count 1) count))
(assert (not (and
  (invariant nextStart p nextDone nextCount (+ n 1))
  (= (or nextDone (containsX nextStart p)) (or seen (= x p))))))
(check-sat)
