# Shared by the fire and receipt steps of daily-release.yml. Never force-push.
commit_release_receipt() {
  git config user.name "aiva-bot"
  git config user.email "aiva-bot@users.noreply.github.com"
  git add -- "data/review/daily/$RELEASE_DATE.json"
  git commit -m "$1"
}

push_main_with_retry() {
  for attempt in 1 2 3; do
    if git push origin HEAD:refs/heads/main; then
      echo "push ok (attempt $attempt)"
      return 0
    fi
    [[ "$attempt" == 3 ]] && break
    git pull --rebase --autostash origin main || { git rebase --abort || true; return 1; }
    sleep "$attempt"
  done
  echo "::error::push 连续失败，未确认入库"
  return 1
}
