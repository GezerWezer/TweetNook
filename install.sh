#!/usr/bin/env bash
# Collect pasted source before executing it. The quoted payload avoids interactive
# history expansion; a child Bash keeps exits/options/traps out of the login shell.
# Only read consumes the payload; -c leaves terminal stdin available for prompts.
(
IFS= read -r -d '' tweetnook_install_source <<'TWEETNOOK_INSTALL_SCRIPT' || :
# Install the published TweetNook package in a private, pip-compatible environment.
set -euo pipefail

usage() {
    cat <<'HELP'
Usage: bash install.sh [options]

Install TweetNook on macOS or Linux without changing system Python or shell profiles.
Linux with running systemd defaults to a system-wide service (requests sudo).
macOS and systems without systemd default to manual startup.
These defaults also apply without a terminal. Use --no-service for manual startup.
With a terminal, choose access interactively, and the startup mode where there is a
choice. Manual mode does not start a server. The recommended choice is always option 1.
Review your choices before installation begins.
Explicit --service / --no-service flags skip all prompts.

Run the installer again to update or reinstall. An existing installation keeps its
startup mode, paths, add-ons, archive, and settings; without a terminal it is updated.
Stop manually started TweetNook processes first. A background service is stopped and
restarted automatically.

Options:
  --service              Install and start the system-wide Linux service (default with systemd).
  --no-service           Install for manual startup; do not prompt or start a server.
  --legacy-migration     Include support for migrating older LanceDB archives.
  --access local|network Who can open the Web app: local (this computer only, 127.0.0.1)
                         or network (other devices on your network, 0.0.0.0).
                         Default: network for the Linux service, local otherwise.
                         Updates keep the saved setting unless this is given.
  --reinstall            Reinstall the installed version of an existing installation
                         instead of updating it.
  --version VERSION      Install an exact published version (default: latest stable).
                         An existing installation is updated to that version.
  --python PYTHON        Python version or executable for a new environment (default: 3.12).
  --install-dir PATH     Absolute runtime directory (service: /opt/tweetnook;
                         personal: $XDG_DATA_HOME/tweetnook-runtime or ~/.local/share/tweetnook-runtime).
  --bin-dir PATH         Absolute launcher directory (service: /usr/local/bin;
                         personal: ~/.local/bin).
  --details              Show file locations and maintenance commands after installation.
  -h, --help             Show this help and exit.

Supports 64-bit Intel, AMD, and ARM computers with macOS 13 or later, or Linux other than
Alpine. Requires tar and curl or wget only when uv must be downloaded. uv downloads
a private Python. The environment includes pip for TweetNook's existing service updater.
Existing archives/configuration are kept in their normal locations, outside the runtime.
Run service installation as root or allow sudo. It creates a dedicated tweetnook
account, with data in /var/lib/tweetnook, config in /etc/tweetnook, and cache in
/var/cache/tweetnook. Personal/manual installation must run as a regular user.
The installer checks the service and its Web app before showing a setup address.
Failures show the relevant error and retain a private diagnostic log.
A service unit this installer did not create is never replaced; use its own updater.
HELP
}

# Colors and movement are for terminals. Logs, pipes and NO_COLOR get plain text.
bold='' dim='' accent='' red='' green='' off='' animate=false
if [[ -t 1 && ${TERM:-dumb} != dumb ]]; then
    animate=true
    if [[ ! ${NO_COLOR+x} ]]; then
        bold=$'\033[1m' dim=$'\033[2m' red=$'\033[31m' green=$'\033[32m' off=$'\033[0m'
        case "${COLORTERM:-}:$TERM" in
            truecolor:*|24bit:*) accent=$'\033[38;2;29;155;240m' ;;
            *256color*) accent=$'\033[38;5;39m' ;;
            *) accent=$'\033[36m' ;;
        esac
    fi
fi
# Errors go to stderr, which may be a file while stdout is a terminal.
match_stderr() { if [[ ! -t 2 ]]; then bold='' dim='' accent='' red='' green='' off=''; fi; }

step_active=false
die() {
    # During a step, cleanup shows the message under the failed row.
    if $step_active; then printf 'Error: %s\n' "$*" >> "$log_file"
    else match_stderr; printf '\n  %sError:%s %s\n\n' "$red$bold" "$off" "$*" >&2; fi
    exit 1
}
say() { printf '  %s\n' "$*"; }
note() { printf '  %s%s%s\n' "$dim" "$*" "$off"; }
heading() { printf '\n  %s%s%s\n\n' "$bold" "$1" "$off"; }
success() { printf '\n  %s\342\234\223%s %s%s%s\n\n' "$green" "$off" "$bold" "$1" "$off"; }
fact() { printf '  %s%-10s%s%s\n' "$dim" "$1" "$off" "$2"; }
link() { printf '    %s%s%s\n' "$accent$bold" "$1" "$off"; }
command_line() { printf '    %s' "$accent"; printf '%q ' "$@"; printf '%s\n' "$off"; }
option() {
    printf '  %s%s%s  %s%s%s' "$accent$bold" "$1" "$off" "$bold" "$2" "$off"
    if [[ $1 == 1 ]]; then printf ' %s(recommended)%s' "$dim" "$off"; fi
    printf '\n'
    if [[ -n ${3:-} ]]; then printf '     %s%s%s\n' "$dim" "$3" "$off"; fi
}
cancel() { printf '\n'; say 'Installation cancelled. No changes made.'; printf '\n'; exit 0; }
ask() {
    local prompt=$1 default=$2 hint=$3 answer allowed
    shift 3
    printf '\n'
    while :; do
        read -r -p "  $prompt " answer || cancel
        case "$answer" in q|quit|Q|QUIT) cancel ;; esac
        answer=${answer:-$default}
        for allowed in "$@"; do
            if [[ $answer == "$allowed" ]]; then choice=$answer; return; fi
        done
        say "$hint"
    done
}
choose() { ask 'Choose 1 or 2 (Enter for 1, q to cancel):' 1 'Enter 1 or 2, or q to cancel.' 1 2; }

show_intro() {
    printf '\n'
    if ! $animate; then say 'TweetNook installer'; return; fi
    local line
    # The API reference's logo (web/routes/api_docs.py), redrawn because a terminal's lines
    # are taller. Braces mark the accent-colored arch.
    while IFS= read -r line; do
        line=${line//\{/$accent}
        line=${line//\}/$off$bold}
        printf '  %s%s%s\n' "$bold" "$line" "$off"
    done <<'NOOK'
 .d888888b.
d8888888888b.........
8888    "8888888888888b.
8888      """""""""Y8888
8888      {....}      8888
8888   {.d888888b.}   8888
8888  {d888Y""Y888b}  8888
8888  {8888}    {8888}  8888
8888   {""}      {""}  d888P
8888      888b..d88888P
Y88Y      "Y88888888Y"
 ""           """"
NOOK
}

spinner=
spin() {
    local label=$1 slow_note=$2 frame=0 started=$SECONDS waited detail
    local frames=(
        $'\342\240\213' $'\342\240\231' $'\342\240\271' $'\342\240\270' $'\342\240\274'
        $'\342\240\264' $'\342\240\246' $'\342\240\247' $'\342\240\207' $'\342\240\217'
    )
    # The Linux console's font has no Braille.
    if [[ $TERM == linux ]]; then frames=('|' / - "\\"); fi
    trap 'exit 0' TERM
    # Stops by itself if the installer is killed outright.
    while kill -0 $$ 2>/dev/null; do
        waited=$((SECONDS - started)) detail=
        if (( waited >= 60 )); then detail="$((waited / 60))m $((waited % 60))s"
        elif (( waited >= 3 )); then detail="${waited}s"; fi
        if (( waited >= 15 )) && [[ -n $slow_note ]]; then detail="$detail  $slow_note"; fi
        # Without line wrapping, a narrow terminal cuts the row short instead of repeating it.
        printf '\r\033[?7l  %s%s%s %s  %s%s%s\033[K\033[?7h' \
            "$accent" "${frames[frame]}" "$off" "$label" "$dim" "$detail" "$off"
        frame=$(( (frame + 1) % ${#frames[@]} ))
        sleep 0.1
    done
}
start_step() {
    step_label=$1
    step_active=true
    step_log_start=$(( $(wc -l < "$log_file") + 1 ))
    if $animate; then
        spin "$step_label" "${2:-}" &
        spinner=$!
    fi
}
finish_step() {
    $step_active || return 0
    if [[ -n $spinner ]]; then
        kill "$spinner" 2>/dev/null || true
        wait "$spinner" 2>/dev/null || true
        spinner=
        printf '\r\033[2K'
    fi
    if [[ ${1:-0} == 0 ]]; then printf '  %s\342\234\223%s %s\n' "$green" "$off" "$step_label"
    else printf '  %s\342\234\227 %s%s\n' "$red" "$step_label" "$off"; fi
    step_active=false
}

mode=ask
mode_option=false
install_dir_option=false
bin_dir_option=false
original_args=("$@")
# sudo changes PATH, so the elevated copy is given the user's own for the final hint.
user_path=${user_path:-$PATH}
migration=false
access=
access_option=false
access_chosen=false
reinstall=false
details=false
version=
python_request=3.12
python_option=false
install_dir=${XDG_DATA_HOME:-${HOME:-}/.local/share}/tweetnook-runtime
bin_dir=${HOME:-}/.local/bin
while [[ $# -gt 0 ]]; do
    case "$1" in
        --service|--no-service)
            [[ $mode == ask ]] || die 'Choose only one of --service and --no-service.'
            if [[ $1 == --service ]]; then mode=service; else mode=manual; fi
            mode_option=true
            shift ;;
        --legacy-migration) migration=true; shift ;;
        --reinstall) reinstall=true; shift ;;
        --details) details=true; shift ;;
        --version|--python|--install-dir|--bin-dir|--access)
            [[ $# -ge 2 && -n $2 && $2 != --* ]] || die "$1 requires a value."
            case "$1" in
                --version) version=$2 ;;
                --python) python_request=$2; python_option=true ;;
                --install-dir) install_dir=$2; install_dir_option=true ;;
                --bin-dir) bin_dir=$2; bin_dir_option=true ;;
                --access) access=$2; access_option=true ;;
            esac
            shift 2 ;;
        -h|--help) usage; exit 0 ;;
        *) die "Unknown option: $1 (see --help)." ;;
    esac
done

os=$(uname -s)
case "$os" in Darwin|Linux) ;; *) die 'TweetNook currently supports macOS and Linux.' ;; esac
# Some of TweetNook's packages are published only for these systems. Elsewhere pip would
# fail partway through with an error about a package nobody asked for.
machine=$(uname -m)
# A 64-bit kernel can run a 32-bit system, as Raspberry Pi OS does, so uname isn't enough.
if [[ $(getconf LONG_BIT 2>/dev/null || true) == 32 ]]; then
    die "TweetNook doesn't support 32-bit systems. On a Raspberry Pi, install the 64-bit Raspberry Pi OS."
fi
case "$machine" in
    x86_64|amd64|aarch64|arm64) ;;
    *) die "TweetNook doesn't support this computer's processor ($machine). It needs a 64-bit Intel, AMD, or ARM one." ;;
esac
if [[ $os == Linux && $(ldd --version 2>&1 || true) == *musl* ]]; then
    die "TweetNook doesn't support Alpine Linux. Use Debian, Ubuntu, or Fedora, for example. In a container, start from a Debian-based image."
fi
if [[ $os == Darwin ]]; then
    macos=$(sw_vers -productVersion 2>/dev/null || true)
    macos=${macos%%.*}
    if [[ $macos =~ ^[0-9]+$ ]] && (( macos < 13 )); then die 'TweetNook needs macOS 13 or later.'; fi
fi
validate_path() {
    [[ $1 == /* && $1 != / && $1 != *[[:cntrl:]]* ]] || die 'Installation paths must be absolute directories without control characters.'
}
$install_dir_option && validate_path "$install_dir"
$bin_dir_option && validate_path "$bin_dir"
case "$access" in ''|local|network) ;; *) die '--access must be local or network.' ;; esac
if [[ -n $version && ! $version =~ ^[0-9][a-zA-Z0-9.!+_-]*$ ]]; then
    die '--version must be a version number, not a package name, URL, or path.'
fi

personal_marker=tweetnook-installer-v1
system_marker=tweetnook-system-installer-v1
installer_marker() { cat "$1/.tweetnook-installer" 2>/dev/null || true; }
# Read from file names, not by running the environment's Python, so an installation whose
# Python has disappeared is still recognized and can be repaired.
installed_version_in() {
    local info found=
    for info in "$1"/venv/lib/python*/site-packages/tweetnook-*.dist-info; do
        if [[ -f $info/METADATA ]]; then found=${info##*/tweetnook-}; found=${found%.dist-info}; fi
    done
    printf '%s' "$found"
}
has_module_in() {
    local module
    for module in "$1"/venv/lib/python*/site-packages/"$2"; do
        if [[ -d $module ]]; then return 0; fi
    done
    return 1
}
launcher_for() {
    # Only the parent has to exist, so a launcher outlives a runtime that was deleted by hand.
    local parent entrypoint=tweetnook
    parent=$(cd "$(dirname "$1")" 2>/dev/null && pwd -P) || return 1
    if [[ $2 == service ]]; then entrypoint=tweetnook.system_install; fi
    printf '#!/usr/bin/env bash\n# Managed by the TweetNook installer.\nexec %q -I -m %s "$@"\n' \
        "$parent/$(basename "$1")/venv/bin/python" "$entrypoint"
}
is_launcher_for() {
    local expected
    [[ -f $1 && ! -L $1 ]] && expected=$(launcher_for "$2" "$3") && [[ $(cat "$1") == "$expected" ]]
}
on_path() {
    local entry entries
    IFS=: read -r -a entries <<< "$user_path"
    for entry in "${entries[@]}"; do
        # Compares directories, not names: Fedora's /usr/local/sbin is a link to bin.
        if [[ $entry -ef $1 ]]; then return 0; fi
    done
    return 1
}

existing=
existing_version=
existing_runtime=
systemd=false
if [[ $os == Linux ]] && command -v systemctl >/dev/null 2>&1; then
    # Also finds disabled or failed units. Only a unit this installer created is
    # updated in place; never silently repoint or adopt another installation.
    unit_state=$(systemctl show tweetnook.service --property=LoadState --value 2>/dev/null || true)
    if [[ -n $unit_state && $unit_state != not-found ]]; then
        existing_runtime=/opt/tweetnook
        if $install_dir_option; then existing_runtime=$install_dir; fi
        # The unit names the runtime it was installed with, including a custom one.
        unit_python=$(systemctl show tweetnook.service --property=ExecStart --value 2>/dev/null || true)
        unit_python=${unit_python#*path=}
        unit_python=${unit_python%% ; argv*}
        case "$unit_python" in /*/venv/bin/python) existing_runtime=${unit_python%/venv/bin/python} ;; esac
        if [[ $(installer_marker "$existing_runtime") != "$system_marker" ]]; then
            die 'A tweetnook.service unit already exists that this installer did not create. Use tweetnook update from that installation; do not install a second copy. See README.md for migration guidance.'
        fi
        if $install_dir_option && [[ ! $install_dir -ef $existing_runtime ]]; then
            die "TweetNook is already installed in $existing_runtime. Rerun without --install-dir to update it."
        fi
        existing=service
        install_dir=$existing_runtime
        existing_version=$(installed_version_in "$existing_runtime")
    fi
    if systemctl show --property=Version --value >/dev/null 2>&1; then systemd=true; fi
fi
if [[ -z $existing && $(installer_marker "$install_dir") == "$personal_marker" ]]; then
    existing_version=$(installed_version_in "$install_dir")
    if [[ -n $existing_version ]]; then
        existing=manual
        existing_runtime=$install_dir
    fi
fi
existing_migration=false
if [[ -n $existing ]]; then
    if $mode_option && [[ $mode != "$existing" ]]; then
        if [[ $existing == service ]]; then
            die 'TweetNook is already installed as a background service. Rerun without --no-service to update it.'
        fi
        die 'An existing personal installation was found. Rerun without --service to update it; moving it to a service must be done explicitly.'
    fi
    mode=$existing
    # Updates must keep a previously installed migration add-on and refresh its dependencies.
    if has_module_in "$existing_runtime" lancedb; then existing_migration=true; fi
    # Without a version there is nothing to repeat: the package itself is missing.
    if $reinstall && [[ -z $existing_version ]]; then reinstall=false; fi
    if $reinstall && [[ -n $version && $version != "$existing_version" ]]; then
        die "--reinstall keeps the installed version ($existing_version). Use --version without --reinstall to change versions."
    fi
elif $reinstall; then
    die 'TweetNook is not installed here, so there is nothing to reinstall.'
fi
action=install
if [[ -n $existing ]]; then
    action=update
    if $reinstall; then action=reinstall; fi
fi

prompt=false
if [[ -t 0 && -t 1 ]] && ! $mode_option; then prompt=true; fi
trap cancel INT
if [[ ${TWEETNOOK_INSTALL_REVIEWED:-} != 1 ]]; then show_intro; fi
# A requested version or a missing package leaves nothing to choose.
if $prompt && [[ $action == update && -z $version && -n $existing_version ]]; then
    heading "TweetNook $existing_version is already installed"
    option 1 'Update to the latest version' 'Keeps your archive, settings, and add-ons.'
    option 2 "Reinstall $existing_version" 'Repairs this version without updating.'
    choose
    if [[ $choice == 2 ]]; then action=reinstall; fi
fi
if [[ $mode == ask ]]; then
    mode=manual
    if $systemd; then mode=service; fi
    # Elsewhere, manual startup is the only way to run it.
    if $prompt && $systemd; then
        heading 'How should TweetNook run?'
        option 1 'Background service' 'Starts at boot.'
        option 2 'Manual startup' 'Start it yourself when you need it.'
        choose
        if [[ $choice == 2 ]]; then mode=manual; fi
    fi
fi
if [[ -z $existing ]] && ! $access_option; then
    # New installations default to this computer only, except the Linux service,
    # which is usually set up from another device. Updates keep the saved host.
    default_access=local
    if [[ $mode == service ]]; then default_access=network; fi
    access=$default_access
    if $prompt; then
        heading 'Who can access TweetNook?'
        local_choice=1
        if [[ $default_access == network ]]; then
            local_choice=2
            option 1 'Other devices on your network'
            option 2 'This computer only'
        else
            option 1 'This computer only'
            option 2 'Other devices on your network'
        fi
        choose
        if [[ $choice == "$local_choice" ]]; then access=local; else access=network; fi
        # A deliberate choice replaces a host already saved by an earlier archive.
        access_option=true
        access_chosen=true
    fi
fi
needs_sudo=false
if [[ $mode == service ]]; then
    $systemd || die '--service requires Linux with running systemd. Use --no-service for manual startup.'
    for candidate in "$install_dir" "${XDG_DATA_HOME:-${HOME:-}/.local/share}/tweetnook-runtime"; do
        if [[ $(installer_marker "$candidate") == "$personal_marker" ]]; then
            die 'An existing personal installation was found. Keep its current paths and use tweetnook update; migration must be explicit.'
        fi
    done
    if [[ $existing != service ]] && ! $install_dir_option; then install_dir=/opt/tweetnook; fi
    $bin_dir_option || bin_dir=/usr/local/bin
    if [[ $(id -u) != 0 ]]; then
        # Never turn an existing personal install into a different, empty archive. A command
        # left by this service, for example after `tweetnook service uninstall`, is its own.
        existing_command=$(command -v tweetnook || true)
        [[ $existing == service || -z $existing_command ]] || is_launcher_for "$existing_command" "$install_dir" service \
            || die 'TweetNook is already on PATH. Keep using that installation; do not install a second copy.'
        command -v sudo >/dev/null 2>&1 || die 'Run service installation as root or install sudo.'
        needs_sudo=true
    fi
    PATH="$PATH:/usr/local/sbin:/usr/sbin:/sbin"
    export PATH
    umask 022
    for command in getent useradd install stat nologin; do
        command -v "$command" >/dev/null 2>&1 || die "System service installation requires $command."
    done
else
    [[ $(id -u) != 0 ]] || die 'Run personal/manual installation as your regular user, without sudo. Root installation requires Linux with systemd and --service.'
    [[ -n ${HOME:-} && $HOME == /* ]] || die 'HOME must be an absolute path.'
fi
# Keep the command an installation already has, wherever an earlier --bin-dir put it.
bin_dir_found=false
if ! $bin_dir_option; then
    existing_command=$(command -v tweetnook || true)
    if is_launcher_for "$existing_command" "$install_dir" "$mode"; then
        bin_dir=$(dirname "$existing_command")
        bin_dir_found=true
    fi
fi
validate_path "$install_dir"
validate_path "$bin_dir"

if [[ ${TWEETNOOK_INSTALL_REVIEWED:-} != 1 ]]; then
    release=${version:-latest version}
    case "$action" in
        install) verb=Install ;;
        update) verb=Update; release="${existing_version:-incomplete installation}"$' \342\206\222 '"$release" ;;
        reinstall) verb=Reinstall; release=$existing_version ;;
    esac
    heading "Ready to $(printf '%s' "$verb" | tr '[:upper:]' '[:lower:]')"
    fact Version "$release"
    if [[ $mode == service ]]; then fact Runs 'as a background service, under its own account'
    else fact Runs 'when you start it, under your account'; fi
    case "$access" in
        local) fact Access 'this computer only' ;;
        network) fact Access 'other devices on your network' ;;
    esac
    if $existing_migration; then fact Add-on 'legacy archive migration (installed)'
    elif $migration; then fact Add-on 'legacy archive migration'; fi
    if [[ -n $existing || $needs_sudo == true ]]; then printf '\n'; fi
    if [[ -n $existing ]]; then
        note 'Keeps your archive and settings.'
        if [[ $mode == service ]]; then note 'The service stops briefly and restarts.'
        else note 'Stop TweetNook before continuing.'; fi
    fi
    if $needs_sudo; then note 'Needs administrator access.'; fi
    if $prompt; then
        ask "$verb now? (Y/n):" y 'Enter y to continue or n to cancel.' y Y yes YES n N no NO
        case "$choice" in n|N|no|NO) cancel ;; esac
    fi
fi
if $needs_sudo; then
    $mode_option || original_args+=(--service)
    if $access_chosen; then original_args+=(--access "$access"); fi
    if $bin_dir_found; then original_args+=(--bin-dir "$bin_dir"); fi
    if [[ $action == reinstall ]]; then original_args+=(--reinstall); fi
    # This marker only avoids repeating the reviewed UI; explicit flags already
    # skip prompts. The elevated process repeats every installation safety check.
    # The documented command runs from a string, with no file to hand over. Passing the
    # string to sudo would copy the whole script into its log, so write it down instead.
    elevated_source=$(mktemp "${TMPDIR:-/tmp}/tweetnook-install-source.XXXXXX")
    trap 'rm -f -- "$elevated_source"' EXIT
    trap 'exit 129' HUP
    trap 'exit 130' INT
    trap 'exit 143' TERM
    {
        # sudo drops these. They go in this private file because proxy addresses can hold
        # passwords, which would otherwise show in sudo's log and the process list.
        for name in http_proxy https_proxy all_proxy no_proxy HTTP_PROXY HTTPS_PROXY ALL_PROXY NO_PROXY \
            NO_COLOR COLORTERM; do
            if [[ -n ${!name:-} ]]; then printf 'export %s=%q\n' "$name" "${!name}"; fi
        done
        printf 'user_path=%q\n' "$user_path"
        printf '%s\n' "$BASH_EXECUTION_STRING"
    } > "$elevated_source"
    elevated_status=0
    sudo env TWEETNOOK_INSTALL_REVIEWED=1 bash "$elevated_source" "${original_args[@]}" || elevated_status=$?
    exit "$elevated_status"
fi

log_file=$(mktemp "${TMPDIR:-/tmp}/tweetnook-install.XXXXXX")
# A failing shell function can enter EXIT while its log redirection is active.
# Retain the real streams so diagnostics and the failed row remain visible.
exec 3>&1 4>&2
lock_dir=
download_file=
download_dir=
launcher_temp=
log_shown=false
service_attempted=false
service_stopped=false
cleanup() {
    local status=$? restarted=
    # The terminal may be gone, for example after a dropped SSH connection. A message that
    # can't be printed must not keep the service stopped or leave the lock behind.
    set +e
    trap '' HUP INT TERM PIPE
    if [[ $status != 0 ]] && $service_stopped; then
        if systemctl start tweetnook.service >> "$log_file" 2>&1; then restarted=yes; else restarted=no; fi
    fi
    [[ -z $download_file ]] || rm -f "$download_file"
    [[ -z $download_dir ]] || rm -rf "$download_dir"
    [[ -z $launcher_temp ]] || rm -f "$launcher_temp"
    [[ -z $lock_dir ]] || rmdir "$lock_dir"
    exec 1>&3 2>&4 3>&- 4>&-
    finish_step "$status"
    if [[ $status == 0 ]]; then rm -f "$log_file"; return; fi
    match_stderr
    {
        printf '\n  %sInstallation stopped%s\n\n' "$red$bold" "$off"
        sed -n "${step_log_start:-1},\$p" "$log_file" | tail -n 12 | while IFS= read -r line; do
            printf '  %s\342\224\202%s %s\n' "$dim" "$off" "$line"
        done
        case "$restarted" in
            yes) printf '\n'; say 'The background service was started again.' ;;
            no) printf '\n'; say 'The background service could not be started again.' ;;
        esac
        # Until a command has run, the log holds only the error shown above.
        if $log_shown; then printf '\n'; note 'Diagnostic log:'; say "  $log_file"; fi
        if $service_attempted; then
            printf '\n'
            note 'Check the service:'; command_line "$launcher" service status
            note 'View its log:'; command_line journalctl -u tweetnook -n 50 --no-pager
        fi
        printf '\n'
    } >&2
    if ! $log_shown; then rm -f "$log_file"; fi
}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

case "$action" in
    update) heading 'Updating' ;;
    reinstall) heading 'Reinstalling' ;;
    *) heading 'Installing' ;;
esac
start_step 'Check requirements'
# Normalize the directories before creating launcher text or comparing an existing command.
[[ ! -L $install_dir ]] || die 'The runtime directory must not be a symbolic link.'
mkdir -p "$(dirname "$install_dir")" "$bin_dir"
install_dir="$(cd "$(dirname "$install_dir")" && pwd -P)/$(basename "$install_dir")"
bin_dir=$(cd "$bin_dir" && pwd -P)
if [[ $mode == service ]]; then
    # The updater executes this runtime as root. No other user may be able to
    # replace it or its global launcher through a writable parent directory.
    check_system_directory() {
        local owner permissions
        owner=$(stat -c %u "$1")
        permissions=$(stat -c %a "$1")
        if [[ $owner != 0 ]] || (( (8#$permissions & 022) != 0 )); then
            die "System runtime and command paths must be root-owned and not writable by other users: $1"
        fi
    }
    for directory in "$(dirname "$install_dir")" "$bin_dir"; do
        while :; do
            check_system_directory "$directory"
            [[ $directory != / ]] || break
            directory=$(dirname "$directory")
        done
    done
    if [[ -d $install_dir ]]; then check_system_directory "$install_dir"; fi
fi
venv_dir=$install_dir/venv
python=$venv_dir/bin/python
launcher=$bin_dir/tweetnook
if [[ -e $launcher || -L $launcher ]]; then
    is_launcher_for "$launcher" "$install_dir" "$mode" || die "Refusing to replace an existing command: $launcher. Keep using that installation, or choose another --bin-dir."
fi
existing_command=$(command -v tweetnook || true)
if [[ -n $existing_command && ! $existing_command -ef $launcher ]]; then
    die "TweetNook is already on PATH at $existing_command. Keep using it, or remove its PATH entry before installing a separate environment. Your archive does not need to move."
fi

marker=$install_dir/.tweetnook-installer
marker_value=$personal_marker
if [[ $mode == service ]]; then marker_value=$system_marker; fi
if [[ -e $install_dir ]]; then
    [[ -d $install_dir && -O $install_dir && -f $marker && ! -L $marker && $(cat "$marker") == "$marker_value" ]] || die "Refusing to modify an unmanaged runtime directory: $install_dir"
else
    mkdir "$install_dir"
    printf '%s\n' "$marker_value" > "$marker"
fi
mkdir "$install_dir/.install-lock" 2>/dev/null || die "Another installer may be running. If it was interrupted, remove the empty $install_dir/.install-lock directory before retrying."
lock_dir=$install_dir/.install-lock
finish_step
log_shown=true

ensure_uv() {
    if [[ -x $install_dir/bootstrap/uv ]]; then
        uv=$install_dir/bootstrap/uv
    elif command -v uv >/dev/null 2>&1; then
        uv=$(command -v uv)
    else
        # uv's own installer needs it, and minimal Red Hat-based systems don't have it.
        command -v tar >/dev/null 2>&1 || die 'Install tar, then rerun this installer.'
        echo 'Downloading uv from astral.sh to prepare the private Python environment...'
        download_file=$(mktemp "${TMPDIR:-/tmp}/tweetnook-uv.XXXXXX")
        if command -v curl >/dev/null 2>&1; then
            curl --fail --silent --show-error --location --proto '=https' --tlsv1.2 \
                https://astral.sh/uv/install.sh --output "$download_file"
        elif command -v wget >/dev/null 2>&1; then
            wget --https-only -q https://astral.sh/uv/install.sh -O "$download_file"
        else
            die 'Install curl, wget, or uv, then rerun this installer.'
        fi
        UV_UNMANAGED_INSTALL="$install_dir/bootstrap" sh "$download_file"
        uv=$install_dir/bootstrap/uv
    fi
}

create_environment() {
    UV_PYTHON_INSTALL_DIR="$install_dir/python" "$uv" --no-config venv --no-project \
        --allow-existing --seed --python "$python_request" "$venv_dir"
}
prepare_environment() {
    [[ ! -L $venv_dir ]] || die 'The private environment must not be a symbolic link.'
    if [[ ! -f $venv_dir/pyvenv.cfg || ! -x $python ]]; then
        ensure_uv
        echo "Creating the private Python environment in $venv_dir ..."
        # This is a normal venv, not a uv tool environment; pip remains its package manager.
        # Resume an interrupted creation without clearing unrelated diagnostic files.
        # Prefer a private Python: one that belongs to the system disappears when the system
        # moves to a newer version. The system's is the fallback where downloads are blocked.
        if $python_option; then create_environment
        elif ! UV_PYTHON_PREFERENCE=only-managed create_environment; then
            echo 'Could not download Python. Using one already on this computer ...'
            create_environment
        fi
    fi
    [[ -f $venv_dir/pyvenv.cfg && -x $python ]] || die "The private environment is incomplete: $venv_dir. Preserve it for diagnosis and choose a new --install-dir to retry."
    "$python" -I -c 'import sys; assert sys.version_info >= (3, 12), "Python 3.12 or newer is required"; assert sys.prefix != sys.base_prefix, "Expected a virtual environment"'
    if ! "$python" -I -m pip --version >/dev/null 2>&1; then
        ensure_uv
        "$uv" --no-config pip install --python "$python" pip
    fi
}
start_step 'Prepare Python environment'
prepare_environment >> "$log_file" 2>&1
finish_step

requirement=tweetnook
extras=
if $migration || $existing_migration; then extras=legacy-migration; fi
if [[ -n $extras ]]; then requirement="${requirement}[$extras]"; fi
package=$requirement
if [[ -n $version ]]; then package="$package==$version"; fi

check_stopped() {
    # A foreground server has no PID file. Inspect processes using this environment
    # instead of opening the archive/config just to check whether it is in use.
    "$python" -I - <<'PY'
import os
import subprocess
import sys

result = subprocess.run(
    ["ps", "-axo", "pid=,args="], check=True, capture_output=True, text=True
)
for line in result.stdout.splitlines():
    fields = line.strip().split(None, 1)
    if len(fields) != 2 or fields[0] == str(os.getpid()):
        continue
    command = fields[1]
    if f"{sys.prefix}/bin/" in command and (
        "-m tweetnook" in command or f"{sys.prefix}/bin/tweetnook" in command
    ):
        raise SystemExit(
            f"Stop TweetNook processes in this environment before changing the installation (PID {fields[0]})."
        )
PY
}

pip_install() { "$python" -I -m pip --isolated install --disable-pip-version-check "$@"; }
read_version() {
    "$python" -I -c 'from importlib.metadata import version; print(version("tweetnook"))' 2>/dev/null || true
}
archive_file() {
    if [[ $mode == service ]]; then printf '/var/lib/tweetnook/archive.db'
    elif [[ -n ${XDG_DATA_HOME:-} ]]; then printf '%s/tweetnook/archive.db' "$XDG_DATA_HOME"
    elif [[ $os == Darwin ]]; then printf '%s/Library/Application Support/tweetnook/archive.db' "$HOME"
    else printf '%s/.local/share/tweetnook/archive.db' "$HOME"; fi
}
check_archive_version() {
    # An archive upgraded by a newer release can't be opened by an older one, which would
    # start and answer all the same. Look before the current version is stopped or replaced.
    local archive=$1 supported saved reader=("$python")
    download_dir=$(mktemp -d "${TMPDIR:-/tmp}/tweetnook-package.XXXXXX")
    "$python" -I -m pip --isolated download --quiet --disable-pip-version-check --no-deps \
        --only-binary :all: --dest "$download_dir" "tweetnook==$version"
    supported=$("$python" -I - "$download_dir" <<'PACKAGE'
import re
import sys
import zipfile
from pathlib import Path

for wheel in Path(sys.argv[1]).glob("*.whl"):
    with zipfile.ZipFile(wheel) as package:
        for name in package.namelist():
            if name.startswith("tweetnook/storage/") and name.endswith(".py"):
                found = re.search(rb"^SCHEMA_VERSION = (\d+)", package.read(name), re.M)
                if found:
                    print(int(found[1]))
                    raise SystemExit
PACKAGE
    )
    # Read as the archive's owner: SQLite can create files beside it even when reading.
    if [[ $mode == service ]]; then reader=(runuser -u tweetnook -- "$python"); fi
    saved=$("${reader[@]}" -I - "$archive" <<'ARCHIVE'
import sqlite3
import sys
from pathlib import Path

connection = sqlite3.connect(f"{Path(sys.argv[1]).as_uri()}?mode=ro", uri=True)
print(connection.execute("PRAGMA user_version").fetchone()[0])
ARCHIVE
    )
    if [[ -n $supported ]] && (( saved > supported )); then
        die "TweetNook $version can't open your archive, because a newer version has upgraded it. To go back, restore a backup made before that upgrade."
    fi
}
install_package() {
    installed_version=$(read_version)
    if [[ -n $existing ]]; then
        installed_version=${installed_version:-$existing_version}
        # Any background service was stopped above; a remaining process would keep
        # old code loaded while its files change underneath it.
        check_stopped
        if [[ $action == reinstall ]]; then
            echo "Reinstalling tweetnook==$installed_version ..."
            # Repair TweetNook's own files, then add dependencies for any new add-on.
            pip_install --force-reinstall --no-deps "tweetnook==$installed_version"
            pip_install "$requirement==$installed_version"
        else
            echo "Updating to $package ..."
            pip_install --upgrade "$package"
        fi
    else
        # An interrupted fresh installation resumes without changing its version.
        if [[ -n $installed_version && -n $version && $installed_version != "$version" ]]; then
            die "TweetNook $installed_version is already installed here. Rerun without --version, or stop it and update it with this installer."
        fi
        if [[ -n $installed_version && ( -n $extras || $mode == service ) ]]; then check_stopped; fi
        if [[ -z $installed_version || -n $extras ]]; then
            echo "Installing $package ..."
            pip_install "$package"
        fi
    fi
    "$python" -I -m tweetnook --version
    "$python" -I -m tweetnook --help >/dev/null
    new_version=$(read_version)
}
archive=$(archive_file)
if [[ -n $version && $version != "$existing_version" && -e $archive ]]; then
    start_step "Check that $version can open your archive"
    check_archive_version "$archive" >> "$log_file" 2>&1
    finish_step
fi
if [[ $existing == service ]]; then
    start_step 'Stop background service'
    service_stopped=true
    systemctl stop tweetnook.service >> "$log_file" 2>&1
    finish_step
fi
case "$action" in
    update) start_step 'Update TweetNook' ;;
    reinstall) start_step 'Reinstall TweetNook' ;;
    *) start_step 'Install TweetNook' ;;
esac
install_package >> "$log_file" 2>&1
finish_step

setup_service_account() {
    # Older published packages do not contain the system launcher. Fail before
    # creating accounts or publishing a command rather than installing a broken CLI.
    "$python" -I -c 'import tweetnook.system_install' || die 'This package version does not support system-wide installation.'
    nologin=$(command -v nologin || true)
    [[ -n $nologin ]] || die 'System service installation requires nologin.'
    account=$(getent passwd tweetnook || true)
    if [[ -z $account ]]; then
        useradd --system --user-group --home-dir /var/lib/tweetnook --shell "$nologin" tweetnook
        account=$(getent passwd tweetnook)
    fi
    IFS=: read -r account_name _ account_uid account_gid _ account_home account_shell <<< "$account"
    [[ $account_name == tweetnook && $account_uid =~ ^[0-9]+$ && $account_gid =~ ^[0-9]+$ && $account_home == /var/lib/tweetnook && ( $account_shell == "$nologin" || $account_shell -ef $nologin ) ]] || die 'An incompatible tweetnook account already exists; it was left unchanged.'
    (( 10#$account_uid > 0 )) || die 'An incompatible tweetnook account already exists (UID 0); it was left unchanged.'
    # Refuse to chown existing unrelated directories or follow state symlinks.
    for directory in /var/lib/tweetnook /etc/tweetnook /var/cache/tweetnook; do
        [[ ! -L $directory ]] || die "The service directory must not be a symbolic link: $directory"
        if [[ -e $directory ]]; then
            [[ -d $directory && $(stat -c %u "$directory") == "$account_uid" ]] || die "Refusing to change ownership of an existing service directory: $directory"
        fi
        install -d -m 750 -o "$account_uid" -g "$account_gid" "$directory"
    done
}

apply_access() {
    [[ -n $access ]] || return 0
    host=0.0.0.0
    if [[ $access == local ]]; then host=127.0.0.1; fi
    # Write as the account that owns the archive. Without an explicit choice,
    # keep a host already saved by an existing archive's configuration.
    "$python" -I - "$mode" "$host" "$access_option" <<'ACCESS'
import os
import sys
import tomllib

from tweetnook.config import resolve_paths, update_config_values

mode, host, explicit = sys.argv[1], sys.argv[2], sys.argv[3] == "true"
if mode == "service":
    import pwd

    from tweetnook.system_install import SERVICE_ENVIRONMENT, SERVICE_HOME, SERVICE_USER

    account = pwd.getpwnam(SERVICE_USER)
    if account.pw_uid == 0 or account.pw_dir != SERVICE_HOME:
        raise SystemExit("The TweetNook service account has an invalid UID or home.")
    os.environ.clear()
    os.environ.update(SERVICE_ENVIRONMENT)
    os.initgroups(account.pw_name, account.pw_gid)
    os.setgid(account.pw_gid)
    os.setuid(account.pw_uid)
paths = resolve_paths()
if not explicit:
    try:
        with paths.config_file.open("rb") as handle:
            web = tomllib.load(handle).get("web", {})
    except FileNotFoundError:
        web = {}
    if isinstance(web, dict) and "host" in web:
        raise SystemExit(0)
update_config_values(paths, {"web.host": host})
ACCESS
}

publish_launcher() {
    if [[ ! -e $launcher ]]; then
        launcher_temp=$(mktemp "$bin_dir/.tweetnook.XXXXXX")
        launcher_for "$install_dir" "$mode" > "$launcher_temp"
        chmod 755 "$launcher_temp"
        # Hard-link publication is atomic and refuses a command created in the meantime.
        ln "$launcher_temp" "$launcher" || die "Could not create $launcher; an existing command was left untouched."
    fi
}
if [[ $mode == service ]]; then
    start_step 'Set up background service'
    setup_service_account >> "$log_file" 2>&1
    apply_access >> "$log_file" 2>&1
    publish_launcher >> "$log_file" 2>&1
    service_attempted=true
    "$python" -I -m tweetnook service install --user tweetnook --data-home /var/lib --config-home /etc --cache-home /var/cache >> "$log_file" 2>&1
    service_stopped=false
    finish_step
else
    start_step 'Make the tweetnook command available'
    apply_access >> "$log_file" 2>&1
    publish_launcher >> "$log_file" 2>&1
    finish_step
fi

command_name=tweetnook
path_missing=false
if ! on_path "$bin_dir"; then
    command_name=$launcher
    path_missing=true
fi

service_web_status() {
    # Self-contained so this installer can also check older published packages.
    # Read configuration as the service user, never from root's personal archive.
    "$python" -I - <<'WEB_STATUS'
import http.client
import ipaddress
import json
import os
import pwd
import subprocess
import sys
import time
import tomllib
from urllib.parse import urlsplit

from tweetnook.cli_service import _service_runtime_state, _verify_service_running
from tweetnook.config import WebConfig, resolve_paths
from tweetnook.system_install import SERVICE_ENVIRONMENT, SERVICE_HOME, SERVICE_USER
from tweetnook.web.address import display_web_url


# The server doesn't listen until an archive upgrade finishes, which takes minutes on a large one.
WEB_STARTUP_TIMEOUT = 1800


def wait_for_web(host, port, timeout=20, alive=None):
    """Check the local application, without HTTP proxies or redirects."""
    host = host.strip()
    probe_host = {"0.0.0.0": "127.0.0.1", "::": "::1", "[::]": "::1"}.get(host, host)
    probe_host = probe_host.removeprefix("[").removesuffix("]")
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        remaining = deadline - time.monotonic()
        connection = http.client.HTTPConnection(probe_host, port, timeout=min(1, remaining))
        try:
            connection.request("GET", "/")
            response = connection.getresponse()
            body = response.read(1024)
            if response.status == 200 and b"<title>TweetNook</title>" in body:
                return
            if response.status == 401 and response.getheader("WWW-Authenticate") == "Basic":
                if json.loads(body) == {"detail": "Incorrect password"}:
                    return
        except (OSError, http.client.HTTPException, ValueError):
            pass
        finally:
            connection.close()
        if alive is not None and not alive():
            raise ValueError("The TweetNook service stopped or restarted during its web startup check.")
        time.sleep(max(0, min(0.25, deadline - time.monotonic())))
    raise ValueError(
        f"The TweetNook web app did not respond on its configured port ({port}) "
        f"within {timeout} seconds. Check the service logs for the startup error."
    )


def archive_upgrade_failure(data_dir):
    """Return why the server couldn't upgrade the archive; it serves its pages regardless."""
    try:
        notices = json.loads((data_dir / "notices.json").read_text())
    except (OSError, ValueError):
        return None
    for notice in notices if isinstance(notices, list) else []:
        if isinstance(notice, dict) and notice.get("id") == "archive-upgrade":
            return notice.get("message")
    return None


def setup_address(host, port):
    url = display_web_url(host, port)
    try:
        local = ipaddress.ip_address(urlsplit(url).hostname).is_loopback
    except ValueError:
        local = urlsplit(url).hostname == "localhost"
    if local and host in {"0.0.0.0", "::", "[::]"}:
        scope = "unknown"
    else:
        scope = "local" if local else "network"
    return scope, url, port


def main():
    account = pwd.getpwnam(SERVICE_USER)
    if account.pw_uid == 0 or account.pw_dir != SERVICE_HOME:
        raise ValueError("The TweetNook service account has an invalid UID or home.")
    os.environ.clear()
    os.environ.update(SERVICE_ENVIRONMENT)
    os.initgroups(account.pw_name, account.pw_gid)
    os.setgid(account.pw_gid)
    os.setuid(account.pw_uid)
    _verify_service_running()
    paths = resolve_paths(SERVICE_ENVIRONMENT)
    try:
        with paths.config_file.open("rb") as handle:
            config = WebConfig.model_validate(tomllib.load(handle).get("web", {}))
    except FileNotFoundError:
        # A fresh service may still be importing the app before creating config.
        # Probe the same defaults it will use, without creating files as root.
        config = WebConfig()
    initial = _service_runtime_state()
    wait_for_web(
        config.host,
        config.port,
        timeout=WEB_STARTUP_TIMEOUT,
        alive=lambda: _service_runtime_state() == initial,
    )
    final = _service_runtime_state()
    if initial != final or final[:2] != ("active", "running") or final[2] <= 0:
        raise ValueError("The TweetNook service stopped or restarted during its web startup check.")
    if failure := archive_upgrade_failure(paths.data_dir):
        raise SystemExit(failure)
    print(*setup_address(config.host, config.port), "password" if config.password_hash else "open")


if __name__ == "__main__":
    try:
        main()
    except (KeyError, OSError, ValueError, subprocess.SubprocessError) as error:
        print(f"Could not confirm web startup: {error}", file=sys.stderr)
        sys.exit(1)
WEB_STATUS
}

version_summary() {
    case "$action" in
        update)
            if [[ $new_version == "$existing_version" ]]; then say "Already up to date ($new_version)."
            else say "Updated ${existing_version:-an incomplete installation}"$' \342\206\222 '"$new_version"; fi
            printf '\n' ;;
        reinstall) say "Reinstalled $new_version."; printf '\n' ;;
    esac
}
finish_setup=' to finish setup'
if [[ -n $existing ]]; then finish_setup=; fi
if [[ $mode == service ]]; then
    start_step 'Start the web app' 'A large archive can take several minutes to upgrade.'
    systemctl is-active --quiet tweetnook.service >> "$log_file" 2>&1 || die 'The service did not remain active.'
    web_status=$(service_web_status 2>> "$log_file")
    read -r web_scope web_url web_port web_login <<< "$web_status"
    case "$web_scope" in
        network|local|unknown) ;;
        *) die 'The web startup check returned an invalid address.' ;;
    esac
    finish_step
    success 'TweetNook is running'
    version_summary
    case "$web_scope" in
        network)
            say "Open in your browser$finish_setup:"
            printf '\n'
            link "$web_url" ;;
        local)
            say "Open in a browser on this server$finish_setup:"
            printf '\n'
            link "$web_url"
            printf '\n'
            note 'The configured address accepts connections from this server only.' ;;
        unknown)
            say "The server's network address could not be determined."
            say 'To find its IP address, run on the server:'
            command_line hostname -I
            say "Open that IP address on port $web_port from your browser."
            say "On the server itself: $web_url" ;;
    esac
    printf '\n'
    if [[ $web_login == open && $web_scope != local ]]; then
        say 'No password is set yet. Until you add one in Setup, anyone who can reach'
        say 'this address can open TweetNook.'
        printf '\n'
    fi
    note 'Starts automatically when the server boots.'
else
    case "$action" in
        update) success 'TweetNook is updated' ;;
        reinstall) success 'TweetNook is reinstalled' ;;
        *) success 'TweetNook is installed' ;;
    esac
    version_summary
    say 'Start it when you are ready:'
    printf '\n'
    command_line "$command_name" serve
    printf '\n'
    say "Then open the address it shows$finish_setup."
    if [[ -z $existing && $access == network ]]; then
        say 'Until you add a password in Setup, anyone on your network can open it.'
    fi
    note 'Keep that terminal open while using TweetNook.'
fi

if $path_missing; then
    printf '\n'
    say 'To use the short tweetnook command, add its directory to PATH:'
    # The user's shell, not the installer, should expand the existing PATH.
    # shellcheck disable=SC2016
    printf '\n    %sexport PATH=%q:"$PATH"%s\n' "$accent" "$bin_dir" "$off"
fi
if $details; then
    heading 'Installation details'
    fact Version "$new_version"
    fact App "$install_dir"
    fact Command "$launcher"
    if [[ $mode == service ]]; then
        fact Archive /var/lib/tweetnook
        fact Settings /etc/tweetnook
        fact Cache /var/cache/tweetnook
        printf '\n'
        note 'Status:'; command_line "$command_name" service status
        note 'Restart:'; command_line "$command_name" service restart
        note 'Update:'; command_line "$command_name" update
    else
        printf '\n'
        say 'To update, stop TweetNook and run this installer again.'
    fi
fi
printf '\n'
TWEETNOOK_INSTALL_SCRIPT
exec bash +H -c "$tweetnook_install_source" "${BASH_SOURCE[0]:-}" "$@"
)
