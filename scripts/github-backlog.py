"""Read the live project queue or inspect an issue for session handoff.

python scripts/github-backlog.py --next
python scripts/github-backlog.py --all --json
python scripts/github-backlog.py --resume
python scripts/github-backlog.py --resume --issue 300
This command is read-only; issue details remain the acceptance criteria.
"""
import argparse
import collections
import json
import re
import subprocess
import sys

OWNER = "Gamez0"
REPOSITORY = "Gamez0/lemonade-tycoon"
PROJECT_NUMBER = 2
NEXT_VIEW_NUMBER = 6
QUERY = """query($owner:String!,$number:Int!,$cursor:String){
  user(login:$owner){projectV2(number:$number){url items(first:100,after:$cursor){
    pageInfo{hasNextPage endCursor}
    nodes{id isArchived content{
      __typename
      ...on Issue{number title url state repository{nameWithOwner} labels(first:50){nodes{name}}}
      ...on PullRequest{number title url state repository{nameWithOwner} labels(first:50){nodes{name}}}
    } fieldValues(first:50){nodes{
      ...on ProjectV2ItemFieldSingleSelectValue{name field{...on ProjectV2SingleSelectField{name}}}
      ...on ProjectV2ItemFieldNumberValue{number field{...on ProjectV2Field{name}}}
      ...on ProjectV2ItemFieldTextValue{text field{...on ProjectV2Field{name}}}
    }}}
  }}}
}"""


def read_queue():
    cursor = None
    rows = []
    while True:
        request = dict(query=QUERY, variables=dict(owner=OWNER, number=PROJECT_NUMBER, cursor=cursor))
        result = subprocess.run(["gh", "api", "graphql", "--input", "-"], input=json.dumps(request),
                                capture_output=True, text=True, encoding="utf-8")
        if result.returncode:
            raise RuntimeError(result.stderr.strip() or result.stdout.strip())
        response = json.loads(result.stdout)
        if response.get("errors"):
            raise RuntimeError(str(response["errors"]))
        project = response["data"]["user"]["projectV2"]
        if not project:
            raise RuntimeError("Project is unavailable; check the authenticated account and project permission.")
        for item in project["items"]["nodes"]:
            if item["isArchived"]:
                continue
            content = item.get("content")
            if not content or content.get("state") != "OPEN" or content["repository"]["nameWithOwner"] != REPOSITORY:
                continue
            fields = {}
            for value in item["fieldValues"]["nodes"]:
                if "field" not in value:
                    continue
                fields[value["field"]["name"]] = next(value[key] for key in ("name", "number", "text") if key in value)
            labels = [label["name"] for label in content["labels"]["nodes"]]
            rows.append(dict(number=content["number"], title=content["title"], url=content["url"],
                             kind=content["__typename"], item_id=item["id"], execution=fields.get("Execution", "Unclassified"),
                             priority=fields.get("Priority", "P2"), order=fields.get("Order", 9999),
                             next_action=fields.get("Next action", ""), blocked_by=fields.get("Blocked by", ""),
                             tracker="type:tracker" in labels))
        page = project["items"]["pageInfo"]
        if not page["hasNextPage"]:
            return project["url"], rows
        cursor = page["endCursor"]



def github_output(*arguments):
    result = subprocess.run(["gh", *arguments], capture_output=True, text=True, encoding="utf-8")
    if result.returncode:
        raise RuntimeError(result.stderr.strip() or result.stdout.strip())
    return result.stdout


def github_json(*arguments):
    return json.loads(github_output(*arguments))


def repository_issues(path):
    output = github_output("api", "--paginate", "--jq", ".[] | @json",
                           f"repos/{REPOSITORY}/issues{path}")
    return [json.loads(line) for line in output.splitlines()]


def fallback_candidates():
    for label in ("in-progress", "needs-merge", "ready"):
        issues = repository_issues(f"?state=open&labels=status%3A{label}&per_page=100")
        candidates = [item for item in issues if "pull_request" not in item
                      and "type:tracker" not in {tag["name"] for tag in item["labels"]}]
        if candidates:
            return candidates
    return []


def issue_section(body, title):
    heading = re.search(rf"^##\s+{re.escape(title)}\s*$", body, re.MULTILINE)
    if not heading:
        return ""
    return re.split(r"^#{1,6}\s", body[heading.end():], maxsplit=1, flags=re.MULTILINE)[0].strip()


def linked_pull_requests(issue):
    events = repository_issues(f"/{issue}/timeline?per_page=100")
    prefix = f"https://api.github.com/repos/{REPOSITORY}/pulls/"
    numbers = set()
    for event in events:
        if event["event"] == "cross-referenced":
            url = (event.get("source", {}).get("issue", {}).get("pull_request") or {}).get("url", "")
            if url.startswith(prefix) and url[len(prefix):].isdigit():
                numbers.add(int(url[len(prefix):]))
    return [
        github_json("pr", "view", str(number), "--repo", REPOSITORY, "--json",
                    "number,url,state,isDraft,headRefName,headRefOid,statusCheckRollup,body,isCrossRepository")
        for number in sorted(numbers)
    ]


class ResumeBlocked(RuntimeError):
    """The issue has a recorded condition that prevents resuming it."""


def resume_issue(number, project_row):
    issue = github_json("api", f"repos/{REPOSITORY}/issues/{number}")
    if "pull_request" in issue or issue["state"] != "open":
        raise ResumeBlocked(f"#{number} is not an open issue. Inspect #237 for the next eligible task.")
    labels = {item["name"] for item in issue["labels"]}
    eligible = {"status:in-progress", "status:needs-merge", "status:ready"}
    if labels & {"type:tracker", "status:blocked", "status:deferred",
                             "status:manual", "status:superseded", "status:triage", "status:backlog"}:
        raise ResumeBlocked(f"#{number} requires triage, approval, or other evidence. See {issue['html_url']}.")
    if not project_row and not labels & eligible:
        raise RuntimeError(f"#{number} has no eligible execution label. See {issue['html_url']}.")
    if project_row and project_row["blocked_by"]:
        raise RuntimeError(f"#{number} is blocked: {project_row['blocked_by']}")

    pulls = linked_pull_requests(number)
    merged = [pull for pull in pulls if pull["state"] == "MERGED"]
    if merged:
        raise ResumeBlocked(f"#{number} references merged PR #{merged[0]['number']}; reconcile the issue first.")
    opened = [pull for pull in pulls if pull["state"] == "OPEN"]
    if len(opened) > 1:
        raise RuntimeError(f"#{number} has multiple linked open PRs: " +
                           ", ".join(f"#{pull['number']}" for pull in opened))
    pull = opened[0] if opened else None
    if pull and pull["isCrossRepository"]:
        raise RuntimeError(f"PR #{pull['number']} has a fork head. Verify its repository before resuming.")

    body = issue["body"] or ""
    prerequisites = issue_section(body, "선행 조건") or issue_section(body, "Prerequisites")
    for dependency in set(re.findall(r"(?<![/\w])#(\d+)", prerequisites)):
        item = github_json("api", f"repos/{REPOSITORY}/issues/{dependency}")
        if item["state"] != "closed" or item.get("state_reason") == "not_planned":
            raise ResumeBlocked(f"#{number} is waiting for prerequisite #{dependency}.")
    if pull:
        for dependency in re.findall(r"\bDepends on PR\s*#?(\d+)\b", pull["body"] or "", re.IGNORECASE):
            item = github_json("api", f"repos/{REPOSITORY}/pulls/{dependency}")
            if not item["merged"]:
                raise ResumeBlocked(f"#{number} / PR #{pull['number']} is waiting for PR #{dependency} to merge.")

    lines = [f"#{number} {issue['title']}\n{issue['html_url']}"]
    failed = []
    if pull:
        lines.append(f"PR #{pull['number']}{' (draft)' if pull['isDraft'] else ''}: {pull['url']}")
        lines.append(f"Branch: {pull['headRefName']}\nCurrent PR head: {pull['headRefOid']}")
        lines.append("GitHub checks reported for the current PR:")
        for check in pull["statusCheckRollup"]:
            state = check.get("conclusion") or check.get("status") or check.get("state")
            name = check.get("name") or check.get("context")
            lines.append(f"  {name}: {state}")
            if state in {"FAILURE", "ERROR", "TIMED_OUT", "ACTION_REQUIRED", "CANCELLED", "STALE"}:
                failed.append(name)
        if not pull["statusCheckRollup"]:
            lines.append("  No checks reported.")
    else:
        lines.append("Open PR: none found in the issue timeline. Verify branches before starting work.")
    handoff = issue_section(body, "재개 메모") or issue_section(body, "Handoff")
    lines.append(f"Recorded handoff:\n{handoff}" if handoff else "Recorded handoff: none in the issue body.")
    next_action = (project_row or {}).get("next_action") or issue_section(body, "다음 작업")
    if failed:
        lines.append("Current-head checks to investigate: " + ", ".join(failed))
        if not next_action:
            next_action = "Review the failed check on the existing PR before integration."
    lines.append(f"Next: {next_action or 'Read the issue and existing PR for acceptance criteria and the next action.'}")
    lines.append("Confirm any manual or user approval gates in the issue before acting.")

    return "\n".join(lines)


def resume(number):
    if number is not None:
        print(resume_issue(number, None))
        return
    try:
        _, rows = read_queue()
    except (OSError, ValueError, KeyError, RuntimeError) as error:
        print(f"Projects unavailable: {error}", file=sys.stderr)
        candidates = fallback_candidates()
        resumable = []
        for item in candidates:
            try:
                resumable.append(resume_issue(item["number"], None))
            except ResumeBlocked as blocked:
                print(blocked, file=sys.stderr)
        if len(resumable) != 1:
            listing = ", ".join(f"#{item['number']} {item['title']}" for item in candidates)
            raise RuntimeError(f"Cannot confirm one next issue from repository labels. {listing} "
                               "Check handoff #237 and use --resume --issue NUMBER for a known issue.")
        print(resumable[0])
        return

    rows = [row for row in rows if row["kind"] == "Issue" and not row["tracker"]]
    for status in ("Running", "Ready"):
        candidates = [row for row in rows if row["execution"] == status and not row["blocked_by"]]
        if candidates:
            selected = min(candidates, key=lambda row: (row["order"], row["number"]))
            print(resume_issue(selected["number"], selected))
            return
    raise RuntimeError("No unblocked Running or Ready issue. See #237.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--next", action="store_true", help="Resume Running, otherwise select the first Ready issue")
    group.add_argument("--all", action="store_true", help="Include manual, deferred, blocked, legacy and PR entries")
    group.add_argument("--resume", action="store_true", help="Read the next issue, existing PR and its checks")
    parser.add_argument("--issue", type=int, help="Inspect a specific issue with --resume")
    parser.add_argument("--json", action="store_true", help="Return structured output")
    parser.add_argument("--check", action="store_true", help="Check that every open repository issue is classified on the board")
    args = parser.parse_args()
    if args.resume:
        if args.check or args.json:
            parser.error("--resume cannot be combined with --check or --json")
        resume(args.issue)
        return
    if args.issue is not None:
        parser.error("--issue requires --resume")
    project, rows = read_queue()
    issues = [row for row in rows if row["kind"] == "Issue" and not row["tracker"]]
    if args.check:
        remote = [issue for issue in repository_issues("?state=open&per_page=100")
                  if "pull_request" not in issue]
        tracked = {row["url"] for row in rows if row["kind"] == "Issue"}
        missing = [issue["number"] for issue in remote if issue["html_url"] not in tracked]
        unclassified = [row["number"] for row in rows if row["execution"] == "Unclassified"]
        if missing or unclassified:
            raise RuntimeError(f"Backlog needs triage. Missing issues: {missing}; unclassified items: {unclassified}")
    counts = dict(collections.Counter(row["execution"] for row in issues))
    running = [row for row in issues if row["execution"] == "Running"]
    ready = [row for row in issues if row["execution"] == "Ready"]
    key = lambda row: (row["order"], row["number"])
    if args.next:
        selected = sorted(running or ready, key=key)[:1]
    else:
        selected = sorted(rows if args.all else running + ready, key=key)
    if args.json:
        print(json.dumps(dict(project=project, next_view=f"{project}/views/{NEXT_VIEW_NUMBER}", counts=counts, items=selected), ensure_ascii=False, indent=2))
    else:
        print(f"{project}/views/{NEXT_VIEW_NUMBER}" if args.next else project)
        print(" / ".join(f"{name}: {count}" for name, count in sorted(counts.items())))
        for row in selected:
            print(f"[{row['execution']}] {row['priority']} #{row['number']} {row['title']}\n{row['url']}")
            print(f"Next: {row['next_action']}")
            if row["blocked_by"]:
                print(f"Blocked by: {row['blocked_by']}")
        if not selected:
            print("No Running/Ready issue. Inspect documented blockers and approved backlog; do not invent new scope.")


if __name__ == "__main__":
    # Keep redirected Windows output readable by terminals and API clients.
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    try:
        main()
    except (OSError, ValueError, KeyError, RuntimeError) as error:
        print(f"Cannot read GitHub backlog: {error}", file=sys.stderr)
        raise SystemExit(1)
