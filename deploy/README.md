# Deploying NexusCloud

Deploys are **pull-based**: a systemd timer on the host runs `deploy/autodeploy.sh`
every 5 minutes. Nothing listens on the network for deploy triggers and no
container gets the Docker socket (the old GitHub-webhook container, which mounted
`/var/run/docker.sock`, has been removed).

`autodeploy.sh` deploys a new commit on `main` only when **all its GitHub CI
checks passed**. It then:

1. takes a PostgreSQL backup (`backups/autodeploy/`, last 14 kept)
2. fast-forwards the checkout (it refuses if tracked files have local edits or history diverged)
3. rebuilds and recreates the backend and frontend containers (no `compose down`)
4. waits for the health check, and rolls back to the previous commit if it fails;
   a commit that failed to deploy is skipped until a newer one arrives

## Install the timer (once)

```bash
sudo cp deploy/nexuscloud-autodeploy.service deploy/nexuscloud-autodeploy.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now nexuscloud-autodeploy.timer
systemctl list-timers nexuscloud-autodeploy.timer
```

Edit `NEXUSCLOUD_DIR` / `ExecStart` in the service file if the repository lives elsewhere.

## Manual use

```bash
./deploy.sh --check    # what would happen
./deploy.sh            # deploy origin/main if CI is green
./deploy.sh --force    # deploy even if CI is not green
tail -f /var/log/nexuscloud-autodeploy.log
```

## Disable

```bash
sudo systemctl disable --now nexuscloud-autodeploy.timer
```
