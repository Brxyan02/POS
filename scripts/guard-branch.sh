#!/bin/sh
branch=$(git symbolic-ref --short HEAD 2>/dev/null)
case "$branch" in
  main|master)
    echo "Direct work on '$branch' is blocked. Create a branch: git switch -c feat/<context>-<topic>" >&2
    exit 1
    ;;
esac
