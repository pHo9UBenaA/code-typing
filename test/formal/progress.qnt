module progress {
  // One segment, one outstanding save. Repeated resets cannot make a stale attempt current.
  type State = { pending: str, done: bool, scored: bool }
  pure val empty = { pending: "none", done: false, scored: false }
  pure def choices(s: State): Set[str] =
    if (s.pending == "none") Set("finish", "reset") else Set("save", "fail", "reset")

  pure def advance(s: State, op: str): State =
    if (op == "finish") s.with("pending", "current")
    else if (op == "reset") { ...s, done: false, pending: if (s.pending == "none") "none" else "stale" }
    else if (op == "save") { pending: "none", done: s.done or s.pending == "current", scored: true }
    else s

  pure def safe(s: State, op: str): bool = {
    val t = advance(s, op)
    and {
      t.done implies t.scored,
      s.scored implies t.scored,
      op != "save" implies t.scored == s.scored,
      op == "save" implies (t.scored and t.pending == "none"),
      (op == "save" and s.pending == "current") implies t.done,
      op == "reset" implies not(t.done),
      (op == "save" and s.pending == "stale") implies t.done == s.done,
      op == "fail" implies t == s,
    }
  }

  pure def expand(states: Set[State]): Set[State] =
    states.union(states.map(s => choices(s).map(op => advance(s, op))).flatten())

  // Require a fixed point, not just a successful search to a chosen depth.
  run closureTest = {
    val reachable = 1.to(6).fold(Set(empty), (states, _) => expand(states))
    assert(expand(reachable) == reachable and
      reachable.forall(s => choices(s).forall(op => safe(s, op))))
  }

  var state: State
  var event: str
  action init = all { state' = empty, event' = "init" }
  action perform(op: str): bool = all {
    choices(state).contains(op),
    assert(safe(state, op)),
    state' = advance(state, op),
    event' = op,
  }
  action step = {
    nondet op = choices(state).oneOf()
    perform(op)
  }
  run retryTest = init.then(perform("reset")).then(perform("reset"))
    .then(perform("finish")).then(perform("fail")).then(perform("fail"))
    .then(perform("reset")).then(perform("reset")).then(perform("fail")).then(perform("save"))
    .then(perform("finish")).then(perform("reset")).then(perform("save")).then(perform("reset"))
    .then(perform("finish")).then(perform("save")).then(perform("reset"))
}
