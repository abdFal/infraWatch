# CI/CD with GitHub Actions

Every pull request to `main` is checked, and every push or merge to `main` is deployed to the EC2 server automatically.

```
push / merge to main
  │
  ▼
GitHub-hosted runner (ubuntu-latest)
  ├─ ci:     npm ci → typecheck → lint → build          (also runs for PRs to main)
  └─ deploy: OIDC → assume IAM role InfraWatchGitHubDeploy
             └─ SSM Run Command on infrawatch-dev (as root → sudo -iu ubuntu)
                  git fetch + reset to the pushed commit
                  deploy/scripts/deploy.sh: npm ci → prisma migrate deploy → next build → pm2 restart → /api/health
```

| File | Purpose |
| --- | --- |
| [.github/workflows/ci-cd.yml](../.github/workflows/ci-cd.yml) | The workflow: triggers, CI job, deploy job |
| [.github/scripts/ssm-deploy.sh](../.github/scripts/ssm-deploy.sh) | Sends the deploy to the server through SSM and waits for the result |
| [deploy/scripts/deploy.sh](../deploy/scripts/deploy.sh) | What runs on the server. You can also run it by hand. |
| [docs/iam-github-oidc-trust.json](iam-github-oidc-trust.json) | Who may assume the deploy role: only `abdFal/infraWatch`, only `main` |
| [docs/iam-github-deploy-policy.json](iam-github-deploy-policy.json) | What the role may do: run a shell script on this one instance and read the result |

**Why OIDC + SSM:** GitHub stores no AWS access keys and no SSH key. Each run gets AWS credentials that expire within an hour, and port 22 never has to be opened for GitHub's runners.

**Trade-off to know:** `AWS-RunShellScript` runs commands as root on the instance. The role is therefore limited to one instance, one document, and pushes to `main` of this repository. Anyone who can push to `main` can deploy, so protect the branch (step 6).

Where to run each step is marked **(Mac)**, **(server)** or **(GitHub)**. The Mac commands use your admin profile `default` and must run in the project folder.

## 1. Register GitHub as an identity provider in AWS (Mac, once per account)

Check whether it already exists:

```bash
aws iam list-open-id-connect-providers --profile default
```

If no ARN ending in `token.actions.githubusercontent.com` is listed, create it:

```bash
aws iam create-open-id-connect-provider --url https://token.actions.githubusercontent.com --client-id-list sts.amazonaws.com --profile default
```

If your AWS CLI says a thumbprint is required, it's an old version: run `brew upgrade awscli`, or add `--thumbprint-list 6938fd4d98bab03faadb97b34396831e3780aea1`. AWS doesn't use the thumbprint for GitHub any more.

## 2. Create the deploy role (Mac)

```bash
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text --profile default); echo "$ACCOUNT_ID"
```

Create the role with the trust policy. `sed` fills in your account ID:

```bash
aws iam create-role --role-name InfraWatchGitHubDeploy --description "GitHub Actions deploy for abdFal/infraWatch main" --assume-role-policy-document "$(sed "s/ACCOUNT_ID/$ACCOUNT_ID/g" docs/iam-github-oidc-trust.json)" --profile default
```

Attach the permissions. Replace the instance ID if your server changes:

```bash
aws iam put-role-policy --role-name InfraWatchGitHubDeploy --policy-name InfraWatchDeployViaSSM --policy-document "$(sed -e "s/ACCOUNT_ID/$ACCOUNT_ID/g" -e "s/INSTANCE_ID/i-0655fe5ecf17c1f7a/g" docs/iam-github-deploy-policy.json)" --profile default
```

Copy the role ARN for step 4:

```bash
aws iam get-role --role-name InfraWatchGitHubDeploy --query Role.Arn --output text --profile default
```

## 3. Check that SSM can reach the server (Mac)

```bash
aws ssm describe-instance-information --filters Key=InstanceIds,Values=i-0655fe5ecf17c1f7a --query "InstanceInformationList[].PingStatus" --output text --region ap-southeast-2 --profile default
```

Expected: `Online`. You already use Session Manager on this instance, so it should be.

## 4. Add repository variables (GitHub)

In the repository: **Settings → Secrets and variables → Actions → Variables → New repository variable**. These are identifiers, not secrets, so they go under **Variables**:

| Name | Value |
| --- | --- |
| `AWS_REGION` | `ap-southeast-2` |
| `AWS_DEPLOY_ROLE_ARN` | the ARN from step 2 |
| `EC2_INSTANCE_ID` | `i-0655fe5ecf17c1f7a` |

## 5. Switch the server to `main` (server)

Through Session Manager or SSH:

```bash
sudo su - ubuntu
```

```bash
cd /var/www/devops-dashboard && git status
```

`git status` must say **nothing to commit**. The deploy runs `git reset --hard`, which throws away local changes to tracked files. `.env` is untracked and is never touched.

```bash
git fetch origin && git checkout main && git pull --ff-only && git log --oneline -1
```

## 6. Protect `main` (GitHub, recommended)

**Settings → Branches → Add branch ruleset** (or *branch protection rule*) for `main`:

- Require a pull request before merging
- Require status checks to pass, and select **Lint, typecheck & build**
- Block force pushes

From then on, `development` → PR → green check → merge → automatic deploy.

## 7. First run

Commit the workflow on `development`, push, and open a pull request to `main`:

- The PR shows the **Lint, typecheck & build** check.
- After you merge, the **Actions** tab shows `CI/CD` with two jobs. **Deploy to EC2** prints the SSM status every 10 seconds and then the server's output.
- A full deploy takes about 5–8 minutes on a t3.micro, most of it `next build`.

You can also start a deploy of `main` by hand: **Actions → CI/CD → Run workflow**.

## Troubleshooting

| Error in the Deploy job | Cause and fix |
| --- | --- |
| `Not authorized to perform sts:AssumeRoleWithWebIdentity` | The trust policy doesn't match the token. The repository name is case-sensitive (`abdFal/infraWatch`), and only `main` may deploy. Also check that step 1 was done in the same account. |
| `Could not load credentials from any providers` | `AWS_DEPLOY_ROLE_ARN` or `AWS_REGION` variable is missing (step 4). |
| `AccessDeniedException ... ssm:SendCommand` | The instance ID in the role policy differs from `EC2_INSTANCE_ID`. Re-run the `put-role-policy` command from step 2 with the right ID. |
| `InvalidInstanceId` | SSM can't reach the instance: it's stopped, in another region, or its role lacks the SSM managed-instance policy. Check step 3. |
| Status `Failed`, output shows a build error | The same error would fail locally: run `npm run build` on your Mac. |
| Status `Failed`, `Health check failed` | The app didn't start. Read the PM2 lines printed in the job, or run `pm2 logs devops-dashboard` on the server. |
| `JavaScript heap out of memory` | The build ran out of memory. Check that the 2 GB swap is still active: `swapon --show`. |
| `fatal: detected dubious ownership` or `Permission denied` in `.git` | Files in the app folder are owned by root. On the server: `sudo chown -R ubuntu:ubuntu /var/www/devops-dashboard`. |

## Notes

- **Short downtime during a deploy.** `npm ci` and `next build` run while the old version is still serving, and PM2 restarts at the end. Expect a few seconds of errors around the restart. Zero-downtime deploys would need two app instances or a separate build directory.
- **If a build fails, nothing is restarted**, but `.next` may be half-written. Fix the error and push again, or run `git reset --hard <last good commit> && bash deploy/scripts/deploy.sh` on the server.
- **Cost:** SSM Run Command and OIDC are free. GitHub-hosted runners are free for public repositories.
