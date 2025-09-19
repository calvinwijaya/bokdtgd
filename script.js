document.addEventListener('DOMContentLoaded', () => {
    const svg = d3.select("#vis-svg");
    const container = document.getElementById('vis-container');
    const backButton = document.getElementById('backButton');
    const loadingIndicator = document.getElementById('loading');
    const headerTitle = document.querySelector("header h2");
    const kbkButtons = document.querySelectorAll("#kbk-buttons button");

    let width, height;
    let root, nodeSelection, labelSelection;

    const SHEET_ID = "1tvcs0Y0IrfTjWb125l3303V9Qz8nBiYcGVdsJVJ5Jt8";
    const API_KEY = "AIzaSyA3Pgj8HMdb4ak9jToAiTQV0XFdmgvoYPI";

    function setDimensions() {
        width = container.clientWidth;
        height = container.clientHeight;
        svg.attr("viewBox", `0 0 ${width} ${height}`);
    }

    // --- DATA FETCHING ---
    async function loadCircleData(sheetName) {
        const url = `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/'${sheetName}'!A:Z?key=${API_KEY}`;
        try {
            const res = await fetch(url);
            if (!res.ok) throw new Error(`HTTP error! Status: ${res.status}`);
            const data = await res.json();
            const rows = data.values?.slice(1) || [];
            if (rows.length === 0) throw new Error("No data found in sheet.");

            const hierarchyData = { name: "root", children: [] };
            rows.forEach(row => {
                let currentNode = hierarchyData;
                for (const cell of row) {
                    if (cell) {
                        let childNode = currentNode.children.find(c => c.name === cell);
                        if (!childNode) {
                            childNode = { name: cell, children: [] };
                            currentNode.children.push(childNode);
                        }
                        currentNode = childNode;
                    }
                }
            });
            return hierarchyData;
        } catch (error) {
            console.error("Failed to load or parse data:", error);
            loadingIndicator.textContent = "Error: Could not load data.";
            return null;
        }
    }

    function getTextColorForBg(bgColor) {
        const color = d3.color(bgColor);
        const luminance = 0.299 * color.r + 0.587 * color.g + 0.114 * color.b;
        return luminance > 160 ? "#212121" : "#FFFFFF";
    }

    // compute font size in px (number) based on circle radius
    function computeFontSizePx(d) {
        // font size ~ 6–10% of radius
        const size = d.r * 0.09;
        // clamp so it's never too tiny or too huge
        return Math.max(6, Math.min(size, 14));
    }


    // --- RENDER ---
    function render(data) {
        loadingIndicator.style.display = 'none';

        const hierarchy = d3.hierarchy(data)
            .sum(d => d.children.length > 0 ? 0 : 1)
            .sort((a, b) => b.value - a.value);

        const pack = d3.pack().size([width, height]).padding(8);
        root = pack(hierarchy);
        const allNodes = root.descendants();

        const color = d3.scaleOrdinal(d3.schemePastel1);

        const panZoomGroup = svg.append("g");
        const circleGroup = panZoomGroup.append("g");
        const labelGroup = panZoomGroup.append("g");

        // colors
        allNodes.forEach(d => {
        if (d.depth > 0) {
            const topAncestor = d.ancestors().find(a => a.depth === 1) || d;
            d.fillColor = d3.color(color(topAncestor.data.name))
                        .darker((d.depth - 1) * 0.35);
            d.textColor = getTextColorForBg(d.fillColor); // dynamic per circle
        }
        });


        // circles
        nodeSelection = circleGroup
            .selectAll("g")
            .data(allNodes.slice(1))
            .join("g")
            .attr("class", "circle-node")
            .attr("transform", d => `translate(${d.x},${d.y})`)
            .on("click", (event, d) => {
                if (d.r < 5) return; // ignore tiny
                zoom(d);
                nodeSelection.classed("selected", n => n === d);
            });

        nodeSelection.append("circle")
            .attr("r", d => d.r)
            .attr("fill", d => d.fillColor)
            .attr("stroke", "#000")
            .style("stroke-width", d => Math.max(0.2, d.r / 80));

        // labels
        labelSelection = labelGroup
            .selectAll("text")
            .data(allNodes.slice(1))
            .join("text")
            .attr("class", "node-label")
            .attr("text-anchor", "middle")
            .attr("dominant-baseline", "middle")
            .attr("transform", d => `translate(${d.x},${d.y})`)
            .style("fill", d => d.textColor)
            .style("font-size", d => `${computeFontSizePx(d)}px`)
            .style("font-weight", d => d.depth <= 2 ? "600" : "400")
            .style("opacity", 0)   // start hidden
            .text(d => d.data.name);


        // label wrapping
        labelSelection.call(wrapText);

        // text wrapping function
        function wrapText(selection) {
            selection.each(function(d) {
                const node = d3.select(this);
                const label = d.data.name || "";
                const fontSize = computeFontSizePx(d);
                const maxWidth = Math.max(10, d.r * 1.6); // allowable width in px
                const lineHeight = 1.0; // em
                const maxLines = 3;

                // apply font-size to the text element
                node.style("font-size", `${fontSize}px`);
                node.text(null); // clear existing content

                const words = label.split(/\s+/);
                if (words.length === 0) return;

                // start first tspan
                let tspan = node.append("tspan").attr("x", 0).attr("dy", "0em");
                let line = [];
                let linesUsed = 0;

                for (let i = 0; i < words.length; i++) {
                    line.push(words[i]);
                    tspan.text(line.join(" "));

                    // if this tspan exceeds width, move last word to next line
                    if (tspan.node().getComputedTextLength() > maxWidth) {
                        line.pop();
                        tspan.text(line.join(" "));
                        line = [words[i]];

                        // create new tspan for next line
                        linesUsed++;
                        if (linesUsed >= maxLines) {
                            // last allowed line: put the remaining text truncated with ellipsis
                            const lastTspan = node.append("tspan").attr("x", 0).text(line.join(" ") + "…");
                            // shrink last tspan until it fits
                            let txt = lastTspan.text();
                            while (lastTspan.node().getComputedTextLength() > maxWidth && txt.length > 0) {
                                txt = txt.slice(0, -1);
                                lastTspan.text(txt + "…");
                            }
                            break;
                        } else {
                            tspan = node.append("tspan").attr("x", 0).text(words[i]);
                        }
                    }
                }

                // vertical centering of all tspans:
                const tspans = node.selectAll("tspan").nodes();
                const n = tspans.length;
                const firstDy = -((n - 1) / 2) * lineHeight;
                node.selectAll("tspan")
                    .attr("x", 0)
                    .attr("dy", (d, i) => (i === 0 ? `${firstDy}em` : `${lineHeight}em`));
            });
        }

        function updateLabelVisibility(focusNode) {
            labelSelection
                .transition().duration(300)
                .style("opacity", d => {
                    if (d.parent === focusNode) return 1;
                    if (focusNode === root && d.depth === 1) return 1;
                    return 0;
                });
        }

        // ✅ define zoomBehavior BEFORE using zoom()
        // zoom/pan only; DO NOT change font-size here (we rely on transform only)
        const zoomBehavior = d3.zoom()
            .scaleExtent([0.1, 10])
            .on("zoom", (event) => {
                panZoomGroup.attr("transform", event.transform);
            });

        function computeFontSizePx(d) {
            if (d.r < 8) {
                return 2; // tiny fixed font for very small circles
            }
            const base = d.r * 0.10; // ~10% of radius
            return Math.max(6, Math.min(base, 20));
        }

        function zoom(d) {
            const padding = 1.1;
            const diameter = d.r * 2 * padding;
            const scale = Math.min(width, height) / diameter;
            const translateX = width / 2 - d.x * scale;
            const translateY = height / 2 - d.y * scale;

            svg.transition().duration(750)
                .call(
                    zoomBehavior.transform,
                    d3.zoomIdentity.translate(translateX, translateY).scale(scale)
                );

            updateLabelVisibility(d);
        }

        // ✅ initial view AFTER zoomBehavior is ready
        zoom(root);
        updateLabelVisibility(root);

        backButton.addEventListener('click', () => {
            zoom(root);
            nodeSelection.classed("selected", false);
        });
    }


    // --- INITIALIZE ---
    async function initialize(sheetName = "TFPJ", title = "KBK Teknik Fotogrametri dan Penginderaan Jauh") {
        setDimensions();
        loadingIndicator.style.display = "block";
        svg.selectAll("*").remove(); // clear old visualization
        headerTitle.textContent = title;
        const data = await loadCircleData(sheetName);
        if (data) { render(data); }
        window.addEventListener('resize', () => {
            setDimensions();
            // reinitialize on resize to re-pack correctly
            initialize(sheetName, title);
        }, { once: true });
    }

    // --- BUTTON EVENTS ---
    kbkButtons.forEach(btn => {
        btn.addEventListener("click", () => {
            const sheetName = btn.dataset.sheet;
            const title = btn.dataset.title;
            kbkButtons.forEach(b => b.classList.remove("active"));
            btn.classList.add("active");
            initialize(sheetName, title);
        });
    });

    // default
    document.querySelector('#kbk-buttons button[data-sheet="TFPJ"]').classList.add("active");
    initialize("TFPJ", "KBK Teknik Fotogrametri dan Penginderaan Jauh");
});
