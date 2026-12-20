; Fixed ordinary array, valid concurrency, one JS agent. Workers that have
; not yet started count as idle. Rejection is observed at catch, not earlier.
(set-logic QF_LIA)
(declare-const n Int)
(declare-const limit Int)
(assert (and (>= n 0) (> limit 0)))
(define-fun workers () Int (ite (< n limit) n limit))
; c = next index, i = idle, b = busy, ok = successful tasks, r = rejected
; workers. Each worker exits on first rejection. f = shared failed flag.
(define-fun inv ((c Int) (i Int) (b Int) (ok Int) (r Int) (f Bool)) Bool
  (and (<= 0 c n) (>= i 0) (>= b 0) (>= ok 0) (>= r 0)
       (= c (+ b ok r)) (= f (> r 0))
       (<= (+ i b r) workers) (<= b limit)
       (=> (< (+ i b) workers) (or f (= c n)))))
(push)
(assert (not (inv 0 workers 0 0 0 false)))
(check-sat)
(pop)

(declare-const cursor Int)
(declare-const idle Int)
(declare-const busy Int)
(declare-const successes Int)
(declare-const rejected Int)
(declare-const failed Bool)
(assert (inv cursor idle busy successes rejected failed))
; Promise.allSettled returns only when all workers have exited.
(push)
(assert (= (+ idle busy) 0))
(assert (not (and (= busy 0) (= failed (> rejected 0))
                  (=> (not failed) (= successes n)))))
(check-sat)
(pop)

; Events 0 claim, 1 success, 2 catch and rethrow, 3 normal exit.
(declare-const event Int)
(define-fun claim () Bool (= event 0))
(define-fun success () Bool (= event 1))
(define-fun caught () Bool (= event 2))
(define-fun exit () Bool (= event 3))
(define-fun ready () Bool (and (not failed) (< cursor n)))
(define-fun enabled () Bool
  (or (and claim (> idle 0) ready)
      (and (or success caught) (> busy 0))
      (and exit (> idle 0) (not ready))))
(define-fun next () Int (+ cursor (ite claim 1 0)))
(define-fun ni () Int (+ idle (ite success 1 (ite caught 0 (- 1)))))
(define-fun nb () Int (+ busy (ite claim 1 (ite exit 0 (- 1)))))
(define-fun nf () Bool (or failed caught))
(define-fun rank ((c Int) (i Int) (b Int)) Int (+ (* 2 (- n c)) i (* 2 b)))
; A claim always consumes the first unclaimed index before any await.
; Strictly decreasing rank bounds transitions, not wall time or promise latency.
(assert enabled)
(assert (not (and
  (inv next ni nb (+ successes (ite success 1 0)) (+ rejected (ite caught 1 0)) nf)
  (=> claim (and (< cursor n) (= next (+ cursor 1))))
  (=> (not claim) (= next cursor))
  (=> failed (and nf (not claim)))
  (<= 0 (rank next ni nb))
  (< (rank next ni nb) (rank cursor idle busy)))))
(check-sat)
