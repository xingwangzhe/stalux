; States: 0 normal, 1 later, 2 article, 3 skip.
; Events use the same labels. Predicates for hidden elements are trusted.
(set-logic QF_LIA)
(declare-const hidden Bool)
(declare-const article Bool)
(declare-const later Bool)
(declare-const event Int)
(define-fun spec ((h Bool) (a Bool) (l Bool)) Int
  (ite h 3 (ite a 2 (ite l 1 0))))
; Empty attributes, possibly a non-rendered tag.
(push)
(assert (distinct (ite hidden 3 0) (spec hidden false false)))
(check-sat)
(pop)
; Prefix hypothesis: the loop state matches three independent existence checks.
(define-fun state () Int (spec hidden article later))
(define-fun step () Int
  (ite (or (= state 3) (= event 3)) 3
    (ite (= event 2) 2
      (ite (and (= event 1) (distinct state 2)) 1 state))))
(define-fun expected () Int
  (spec (or hidden (= event 3)) (or article (= event 2)) (or later (= event 1))))
(assert (<= 0 event 3))
(assert (distinct step expected))
(check-sat)
