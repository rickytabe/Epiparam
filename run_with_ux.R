# Run EpiParam on your own computer WITH the new look (blue theme, loading
# screen, placeholders, phone layout, Learn tabs, publication card).
#
# How: open this file in RStudio and click "Source" (or run
#   source("run_with_ux.R")
# from the R console in this folder). The app opens in your browser.
#
# Why this file: the new look is not inside the .Rmd. It lives in deploy/ux/
# and is added to each page as it is sent. On the live server Nginx adds it;
# here this script does the same. "Run Document" on the .Rmd alone shows the
# original look.

# the folder this script is in (= the project folder)
app_dir <- tryCatch(dirname(normalizePath(sys.frame(1)$ofile)), error = function(e) getwd())
rmd <- "Epiparam_Full_App_16_Oct_2026.Rmd"
if (!file.exists(file.path(app_dir, rmd)))
  stop("Can't find ", rmd, " next to this script. Open the project folder and source run_with_ux.R from there.")
setwd(app_dir)
ux_dir <- file.path(app_dir, "deploy", "ux")
if (!dir.exists(ux_dir)) stop("deploy/ux is missing: run 'git pull' first.")

# serve deploy/ux at /epiparam-ux, and add its 4 files to the page's <head>
shiny::addResourcePath("epiparam-ux", ux_dir)
local({
  ns <- asNamespace("rmarkdown")
  orig <- get("rmarkdown_shiny_ui", ns)
  stamp <- as.integer(Sys.time())   # a new number each run, so your edits always show
  wrapped <- function(dir, file) {
    inner <- orig(dir, file)
    function(req) {
      ui <- inner(req)
      if (is.null(ui)) return(NULL)
      htmltools::tagList(
        htmltools::tags$head(
          htmltools::tags$link(rel = "stylesheet", href = paste0("epiparam-ux/epiparam-ux.css?v=", stamp)),
          htmltools::tags$link(rel = "stylesheet", href = paste0("epiparam-ux/epiparam-theme.css?v=", stamp)),
          htmltools::tags$link(rel = "stylesheet", href = paste0("epiparam-ux/epiparam-mobile.css?v=", stamp)),
          htmltools::tags$script(defer = NA, src = paste0("epiparam-ux/epiparam-ux.js?v=", stamp))),
        ui)
    }
  }
  unlockBinding("rmarkdown_shiny_ui", ns)
  assign("rmarkdown_shiny_ui", wrapped, envir = ns)
  lockBinding("rmarkdown_shiny_ui", ns)
})

# render beside the .Rmd: skips a slow (~1 min) scan rmarkdown does otherwise
rmarkdown::run(rmd,
               shiny_args = list(port = as.integer(Sys.getenv("EPIPARAM_PORT", "3838")),
                                 launch.browser = interactive()),
               render_args = list(intermediates_dir = app_dir))
