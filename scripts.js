    $(document).ready(function() {
    console.log('jQuery loaded and document ready');
    const dropdownFields = [
        'adaption_of', 'base', 'characteristics', 'color', 'family',
        'glass', 'ice', 'ingredients', 'num_ingredients', 'last_date', 'mixer', 'servings',
        'shaken_stirred', 'source', 'stars_out_of_3', 'variations'
    ];
    const numericOrDateFields = ['last_date', 'num_ingredients', 'servings', 'volume', 'abv', 'cost', 'number_of_ratings'];
    // NEW: Fields that can use AND logic
    const allowAndFields = ['ingredients', 'characteristics', 'garnish', 'instructions'];
    let unitConversions = {};
    let pendingFilterChange = false;

// NEW: State for the Ingredients Order dropdown
    let currentRecipeData = null;
    let ingredientsOrder = 'Recipe';

// NEW: State for Volume Unit (display only)
    let volumeUnit = 'oz';   // default

// NEW: Recipe scaling
    let currentScale = 1;          // the value currently shown / applied
    let originalServings = 1;      // Servings from the loaded recipe (never changes)
    
// Singular ↔ Plural map for non-numeric units (based on unit_conversions table)
const unitPluralMap = {
    // regular
    'dash': 'dashes',
    'drop': 'drops',
    'chunk': 'chunks',
    'cube': 'cubes',
    'cup': 'cups',
    'scoop': 'scoops',
    'slice': 'slices',
    'pinch': 'pinches',
    'leaf': 'leaves',
    'piece': 'pieces',
    // irregular
    'cherry': 'cherries',
    'berry': 'berries',
    // reverse lookup (plural → singular)
    'dashes': 'dash',
    'drops': 'drop',
    'chunks': 'chunk',
    'cubes': 'cube',
    'cups': 'cup',
    'scoops': 'scoop',
    'slices': 'slice',
    'pinches': 'pinch',
    'leaves': 'leaf',
    'pieces': 'piece',
    'cherries': 'cherry',
    'berries': 'berry'
};

// ===== Mobile type-to-search for User: dropdown =====
function enhanceUserSelectForMobile() {
    if (!(/Mobi|Android/i.test(navigator.userAgent) || window.innerWidth < 768)) {
        return; // desktop – leave native select alone
    }

    var $select = $('#user-select');
    if ($select.data('mobile-enhanced')) return;
    $select.data('mobile-enhanced', true);

    // Hide the original select but keep it in the DOM so existing change handlers still work
    $select.css({ position: 'absolute', left: '-9999px', width: '1px', height: '1px', opacity: 0 });

    var $wrapper = $('<div class="input-with-clear" style="position:relative; min-width:105px;"></div>');
    var $input = $('<input type="text" class="form-control form-control-sm" placeholder="Type to find user..." style="font-size:0.82rem;">');
    var $clearBtn = $('<span class="clear-btn" aria-label="Clear" style="right:6px;">×</span>');
    var $list = $('<div class="mobile-search-list" style="min-width:160px;"></div>');

    $wrapper.append($input).append($clearBtn);
    $select.after($wrapper);
    $wrapper.append($list);

    // Build the list of options from the existing select
    var allOptions = [];
    $select.find('option').each(function () {
        allOptions.push({ value: $(this).val(), text: $(this).text() });
    });

    function renderList(filtered) {
        $list.empty();
        filtered.forEach(function (opt) {
            var $item = $('<div class="mobile-search-item">' + opt.text + '</div>');
            $item.on('click', function () {
                $input.val(opt.text);
                $select.val(opt.value).trigger('change');
                $list.hide();
                $clearBtn.show();
            });
            $list.append($item);
        });
    }

    renderList(allOptions);

    // Keep the visible input in sync with the real select
    var currentText = $select.find('option:selected').text();
    $input.val(currentText === 'All Users' ? '' : currentText);
    if ($input.val()) $clearBtn.show();

    $input.on('input', function () {
        var val = $(this).val().toLowerCase();
        var filtered = allOptions.filter(function (opt) {
            return opt.text.toLowerCase().includes(val);
        });
        renderList(filtered);
        $list.show();
    });

    $input.on('focus', function () {
        renderList(allOptions);
        $list.show();
    });

    $clearBtn.on('click', function () {
        $input.val('');
        $select.val('All').trigger('change');
        renderList(allOptions);
        $list.show();
        $clearBtn.hide();
    });

    $(document).on('click', function (e) {
        if (!$(e.target).closest($wrapper).length) {
            $list.hide();
        }
    });

    // When the real select changes (from other code), keep the input text updated
    $select.on('change.mobileSync', function () {
        var txt = $(this).find('option:selected').text();
        $input.val(txt === 'All Users' ? '' : txt);
        if ($input.val()) $clearBtn.show(); else $clearBtn.hide();
    });
}

// Call it once the page is ready
enhanceUserSelectForMobile();

    function loadUnitConversions(callback) {
        $.ajax({
            url: 'filter.php',
            method: 'GET',
            data: { action: 'getUnitConversions' },
            dataType: 'json',
            success: function(data) {
                console.log('Unit conversions loaded:', data);
                unitConversions = data;
                callback();
            },
            error: function(jqXHR, textStatus, errorThrown) {
                console.error('Unit conversions AJAX failed:', textStatus, errorThrown);
                unitConversions = { 'oz': 1.0 };
                callback();
            }
        });
    }
    function loadTotalCocktails() {
        var user = $('#user-select').val();
        var filters = getFilters();
        $.ajax({
            url: 'filter.php',
            method: 'GET',
            data: {
                action: 'getTotalCocktails',
                user: user,
                filters: JSON.stringify(filters)
            },
            dataType: 'json',
            success: function(data) {
                console.log('Total cocktails:', data);
                if (data && data.total !== undefined) {
                    $('#name-count').text(data.total);
                } else {
                    $('#name-count').text('N/A');
                }
            },
            error: function(jqXHR, textStatus, errorThrown) {
                console.error('Total cocktails AJAX failed:', textStatus, errorThrown);
                $('#name-count').text('N/A');
            }
        });
    }
function loadDistinctValues(term, filtersBefore) {
    return new Promise(function(resolve, reject) {
        var user = $('#user-select').val();
        $.ajax({
            url: 'filter.php',
            method: 'GET',
            data: {
                action: 'getDistinctValues',
                term: term,
                user: user,
                filters: JSON.stringify(filtersBefore)
            },
            dataType: 'json',
            success: function(data) {
                console.log('Distinct values for ' + term + ':', data);
                resolve(data || []);
            },
            error: function(jqXHR, textStatus, errorThrown) {
                console.error('Distinct values AJAX failed for ' + term + ':', textStatus, errorThrown);
                alert('Failed to load options for ' + term + '. Check console for details.');
                resolve([]);
            }
        });
    });
}

function updateOperatorSelect($row, term) {
    var $operatorCell = $row.find('.excel-cell:nth-child(2)');
    var currentOperator = $operatorCell.find('.operator-select').val() || '=';
    var $select = $('<select class="operator-select form-select" name="operator[]"></select>');

    if (numericOrDateFields.includes(term) || term === 'stars_out_of_3') {
        $select.append('<option value="=">=</option>');
        $select.append('<option value="<>">≠</option>');
        $select.append('<option value=">=">>=</option>');
        $select.append('<option value="<"><</option>');
    } else {
        $select.append('<option value="=">=</option>');
        $select.append('<option value="<>">≠</option>');
    }

    $operatorCell.empty().append($select);
    $select.val(currentOperator in $select.find('option').map(function() { return this.value; }).get() ? currentOperator : '=');
}

    // NEW: Smart filter collection — skips same-term filters for parallel fields
    function getFiltersBeforeForDropdown($currentRow, currentTerm) {
        var filters = [];
        var currentLogic = $currentRow.find('.logic-select').val() || 'AND'; // OR or AND for current row
        $('.search-boxes .excel-row').each(function() {
            if ($(this).is($currentRow)) return false;
            var term = $(this).find('.term-select').val();
            var operator = $(this).find('.operator-select').val();
            var value = $(this).find('.value-input').val();
            var logic = $(this).find('.logic-select').val() || 'AND';
            if (!term || !value) return true;
            // Critical rule:
            // If current row uses OR → skip ALL previous rows with same term
            // If current row uses AND → include previous same-term rows (for narrowing)
            if (term === currentTerm && currentLogic === 'OR') {
                return true; // skip this previous filter entirely
            }
            var f = { term: term, operator: operator, value: value };
            if (filters.length > 0) f.logic = logic;
            filters.push(f);
        });
        return filters;
    }

function updateValueInput($row, term, initialValue = '', keepExisting = true) {
    var $valueCell = $row.find('.excel-cell:nth-child(3)');
    var currentValue = '';
    if (keepExisting) {
        currentValue = getRowValue($row) || String(initialValue || '').trim();
    } else {
        currentValue = String(initialValue || '').trim();
    }
    if (currentValue) {
        $row.data('pendingValue', currentValue);
    } else {
        $row.removeData('pendingValue');
    }
    $valueCell.empty();

    var textInputOnlyFields = ['name', 'garnish', 'instructions', 'All'];

    // === Plain text input with Clear X (Name, Garnish, Instructions, All) ===
    if (textInputOnlyFields.includes(term)) {
        var placeholder = 'Type to search...';
        if (term === 'name') {
            placeholder = 'Type name or partial name';
        } else if (term === 'All') {
            placeholder = 'Search all fields...';
        } else {
            placeholder = 'Type ' + term.replace(/_/g, ' ') ;
        }

        var $wrapper = $('<div class="input-with-clear"></div>');
        var $input = $('<input type="text" class="value-input form-control" name="value[]">');
        $input.attr('placeholder', placeholder);

        if (currentValue) {
            $input.val(currentValue);
        }

        var $clearBtn = $('<span class="clear-btn" aria-label="Clear">×</span>');

        $wrapper.append($input).append($clearBtn);
        $valueCell.append($wrapper);

        $clearBtn.on('click', function() {
            $input.val('').trigger('change');
            $(this).hide();
        });

        $input.on('input change', function() {
            if ($(this).val()) {
                $clearBtn.show();
            } else {
                $clearBtn.hide();
            }
        });

        if (currentValue) {
            $clearBtn.show();
        } else {
            $clearBtn.hide();
        }

        $input.on('change input', function () {
            if (typeof updateAllBelow === 'function') {
                updateAllBelow($row);
            }
            $(document).trigger('filtersChanged');
        });

        return;
    }

    if (dropdownFields.includes(term)) {

        // === Mobile: Custom searchable input + scrollable list (with clear X) ===
        if (/Mobi|Android/i.test(navigator.userAgent) || window.innerWidth < 768) {
            var $input = $('<input type="text" class="value-input form-control" name="value[]" placeholder="Type to search...">');
            if (currentValue) $input.val(currentValue);

            var $wrapper = $('<div class="input-with-clear"></div>');
            var $clearBtn = $('<span class="clear-btn" aria-label="Clear">×</span>');

            $wrapper.append($input).append($clearBtn);
            $valueCell.css('position', 'relative').append($wrapper);

            var $list = $('<div class="mobile-search-list"></div>');
            $valueCell.append($list);

            var allOptions = [];

            loadDistinctValues(term, getFiltersBeforeForDropdown($row, term)).then(function(values) {
                allOptions = values || [];
                if (term === 'last_date') {
                    allOptions = allOptions.filter(function (value) { return value !== 'Most Recent'; });
                    allOptions.unshift('Most Recent');
                }

                function renderList(filtered) {
                    $list.empty();
                    filtered.forEach(function(val) {
                        var $item = $('<div class="mobile-search-item">' + val + '</div>');
                        $item.on('click', function() {
                            $input.val(val).trigger('change');
                            $list.hide();
                            $clearBtn.show();
                        });
                        $list.append($item);
                    });
                }

                renderList(allOptions);

                $input.on('input', function() {
                    var val = $(this).val().toLowerCase();
                    var filtered = allOptions.filter(function(opt) {
                        return opt.toLowerCase().includes(val);
                    });
                    renderList(filtered);
                    $list.show();
                });

                $input.on('focus', function() {
                    if (!$input.val()) {
                        renderList(allOptions);   // ← Reset to full list when empty
                    }
                    $list.show();
                });

                $(document).on('click', function(e) {
                    if (!$(e.target).closest($valueCell).length) {
                        $list.hide();
                    }
                });
            });

            $clearBtn.on('click', function() {
                $input.val('').trigger('change');
                renderList(allOptions);           // ← Restore full list after clearing
                $list.show();
                $clearBtn.hide();
            });

            $input.on('input change', function() {
                if ($(this).val()) {
                    $clearBtn.show();
                } else {
                    $clearBtn.hide();
                }
            });

            if (currentValue) {
                $clearBtn.show();
            } else {
                $clearBtn.hide();
            }

            $input.on('change input', function () {
                if (typeof updateAllBelow === 'function') {
                    updateAllBelow($row);
                }
                $(document).trigger('filtersChanged');
            });

            return;
        }

        // === Desktop: Choices.js (uses built-in remove button) ===
        var $select = $('<select class="value-input choices-filter" name="value[]"></select>');
        $select.append('<option value="">Any ' + term.replace(/_/g, ' ') + '</option>');

        $valueCell.append($select);

        var filtersBefore = getFiltersBeforeForDropdown($row, term);

            loadDistinctValues(term, filtersBefore).then(function(values) {
            values = values || [];
            if (term === 'last_date') {
                values = values.filter(function (value) { return value !== 'Most Recent'; });
                values.unshift('Most Recent');
            }
            $.each(values, function(index, value) {
                $select.append($('<option>', { value: value, text: value }));
            });

            var valueToRestore = currentValue;
            if (valueToRestore && !$select.find('option').filter(function() {
                return $(this).val() === valueToRestore;
            }).length) {
                valueToRestore = '';
            }

            if (valueToRestore) {
                $select.val(valueToRestore);
            }

            if ($select.data('choices')) {
                $select.data('choices').destroy();
            }

            var choicesInstance = new Choices($select[0], {
                searchEnabled: true,
                searchPlaceholderValue: 'Type to search...',
                shouldSort: false,
                removeItemButton: true,
                itemSelectText: '',
                searchResultLimit: -1,
                searchChoices: true,
                searchFields: ['label'],
                duplicateItemsAllowed: false,
                position: 'auto'
            });
            $select.data('choices', choicesInstance);

            if (valueToRestore) {
                choicesInstance.setChoiceByValue(valueToRestore);
                loadTotalCocktails();
            }
            $row.removeData('pendingValue');
        });
        
        $select.on('change', function () {
            if (typeof updateAllBelow === 'function') {
                updateAllBelow($row);
            }
            $(document).trigger('filtersChanged');
        });

        return;
    }

    // === Fallback for non-dropdown fields ===
    var $fallbackInput = $('<input type="text" class="value-input form-control" name="value[]">');
    $fallbackInput.attr('placeholder', 'STEP 2: Select or Type a Value');

    if (currentValue) {
        $fallbackInput.val(currentValue);
    }

    $valueCell.append($fallbackInput);

    $fallbackInput.on('change input', function () {
        if (typeof updateAllBelow === 'function') {
            updateAllBelow($row);
        }
        $(document).trigger('filtersChanged');
    });
}
    function getFiltersBefore($row) {
        var filters = [];
        $('.search-boxes .excel-row').each(function() {
            if ($(this).is($row)) return false;
            var term = $(this).find('.term-select').val();
            var operator = $(this).find('.operator-select').val();
            var value = $(this).find('.value-input').val();
            var logic = $(this).find('.logic-select').val() || 'AND';
            if (value && term && term !== "") {
                var filter = {term: term, operator: operator, value: value};
                if (filters.length > 0) filter.logic = logic;
                filters.push(filter);
            }
        });
        return filters;
    }
    
    function getRowValue($row) {
        var $input = $row.find('.value-input').first();
        if ($input.length) {
            var choicesInst = $input.data('choices');
            if (choicesInst && typeof choicesInst.getValue === 'function') {
                var cv = choicesInst.getValue(true);
                if (Array.isArray(cv)) cv = cv[0];
                if (cv) return String(cv);
            }
            var live = ($input.val() || '').toString();
            if (live) return live;
        }
        var pending = $row.data('pendingValue');
        if (pending) return String(pending);
        return '';
    }

    function getFilters() {
        var filters = [];
        $('.search-boxes .excel-row').each(function() {
            var term = $(this).find('.term-select').val();
            var operator = $(this).find('.operator-select').val();
            var value = getRowValue($(this));
            var logic = $(this).find('.logic-select').val() || 'AND';
            if (term && value) {
                var f = {
                    term: term,
                    operator: operator,
                    value: value
                };
                if (filters.length > 0) {
                    f.logic = logic;
                }
                filters.push(f);
            }
        });
        return filters;
    }

    let applyingSavedState = false;
    let lastSearchTimer = null;
    let suppressLastSearchSave = false;

    function collectCurrentDefaults() {
        return {
            filters: getFilters(),
            user: $('#user-select').val() || 'All',
            scale: currentScale,
            volume_unit: volumeUnit,
            ingredients_order: ingredientsOrder
        };
    }

    function collectCurrentSearch() {
        var state = collectCurrentDefaults();
        state.name = $('#name-select').val() || '';
        state.source = $('#source-select').val() || '';
        return state;
    }

    function formatDefaultsSummary(defaults) {
        if (!defaults) {
            return 'No defaults saved. The site blank start will be used.';
        }
        var parts = [];
        (defaults.filters || []).forEach(function (f, i) {
            var label = $('select.term-select:first option[value="' + f.term + '"]').text() || f.term;
            var prefix = (i === 0) ? '' : ((f.logic || 'AND') + ' ');
            parts.push(prefix + label + ' ' + f.operator + ' ' + f.value);
        });
        if (!parts.length) {
            parts.push('No filter rows (site blank start for filters)');
        }
        parts.push('User: ' + (defaults.user || 'All'));
        parts.push('Scale: ' + defaults.scale);
        parts.push('Volume Unit: ' + defaults.volume_unit);
        parts.push('Ingredients Order: ' + defaults.ingredients_order);
        return parts.join(' · ');
    }

    function refreshDefaultsSummary() {
        var $summary = $('#profile-defaults-summary');
        if ($summary.length) {
            $summary.text(formatDefaultsSummary(userDefaults));
        }
        $('#profile-last-known-search').prop('checked', !!useLastSearch);
    }

    function applySiteBlankDisplayPrefs() {
        currentScale = 1;
        volumeUnit = 'oz';
        ingredientsOrder = 'Recipe';
        $('#recipe-scale-input').val(1);
        $('#volume-unit-select').val('oz');
        $('#ingredients-order-select').val('Recipe');
        if (isUserLoggedIn && loggedInUserName) {
            $('#user-select').val(loggedInUserName);
        }
        if (typeof updateUserSelectHighlight === 'function') {
            updateUserSelectHighlight();
        }
    }

    function applyFilterRows(filters) {
        if (!filters || !filters.length) {
            return;
        }
        const $firstRow = $('.search-boxes .excel-row:first');
        const first = filters[0];
        $firstRow.removeData('pendingValue');
        $firstRow.find('.term-select').val(first.term);
        updateOperatorSelect($firstRow, first.term);
        $firstRow.find('.operator-select').val(first.operator);
        updateValueInput($firstRow, first.term, first.value, false);
        for (let i = 1; i < filters.length; i++) {
            var newBox = $('.search-boxes .excel-row:first').clone(true);
            newBox.find('.recipe-scale-cell, .volume-unit-cell, .ingredients-order-cell').remove();
            newBox.find('.remove-box').show();
            newBox.find('.add-box').text('+');
            newBox.find('.term-select').val('');
            newBox.removeData('pendingValue');
            newBox.find('.value-input').removeData('choices');
            $('.search-boxes .excel-row:last').after(newBox);
            const filt = filters[i];
            newBox.find('.term-select').val(filt.term);
            updateOperatorSelect(newBox, filt.term);
            newBox.find('.operator-select').val(filt.operator);
            updateValueInput(newBox, filt.term, filt.value, false);
            newBox.find('.logic-select').val(filt.logic || 'AND');
        }
        updateLogicVisibility();
    }

    function applySavedState(state, includeRecipe) {
        if (!state) {
            return;
        }
        applyingSavedState = true;
        resetFilters();

        var desiredUser = state.user || '';
        if (desiredUser) {
            var $sel = $('#user-select');
            if (desiredUser !== 'All' && $sel.find('option').filter(function () {
                return $(this).val() === desiredUser;
            }).length === 0) {
                $sel.append($('<option>').val(desiredUser).text(desiredUser));
            }
            $sel.val(desiredUser);
            if (typeof updateUserSelectHighlight === 'function') {
                updateUserSelectHighlight();
            }
        }

        if (state.volume_unit) {
            volumeUnit = state.volume_unit;
            $('#volume-unit-select').val(volumeUnit);
        }
        if (state.ingredients_order) {
            ingredientsOrder = state.ingredients_order;
            $('#ingredients-order-select').val(ingredientsOrder);
        }
        var n = parseFloat(state.scale);
        if (!isNaN(n) && n > 0) {
            currentScale = n;
            $('#recipe-scale-input').val(n);
        }

        applyFilterRows(state.filters || []);

        if (includeRecipe && state.name) {
            var $nameSelect = $('#name-select');
            if (!$nameSelect.find('option').filter(function () {
                return $(this).val() === state.name;
            }).length) {
                $nameSelect.append($('<option>').val(state.name).text(state.name));
            }
            $nameSelect.val(state.name);
            window.skipNameReset = true;
            updateNames();
            updateSources();
            setTimeout(function () {
                if (state.source) {
                    var $source = $('#source-select');
                    if (!$source.find('option').filter(function () {
                        return $(this).val() === state.source;
                    }).length) {
                        $source.append($('<option>').val(state.source).text(state.source));
                    }
                    $source.val(state.source).trigger('change');
                }
            }, 250);
        } else {
            loadTotalCocktails();
            updateNames();
        }

        setTimeout(function () {
            applyingSavedState = false;
        }, 1200);
    }

    function applyUserDefaults() {
        applySavedState(userDefaults, false);
    }

    function applyLastSearch() {
        applySavedState(lastSearch, true);
    }

    function saveLastSearchNow(done) {
        if (suppressLastSearchSave || !isUserLoggedIn || !useLastSearch) {
            if (done) done();
            return;
        }
        var payload = JSON.stringify(collectCurrentSearch());
        if (navigator.sendBeacon) {
            var body = new URLSearchParams();
            body.set('action', 'saveLastSearch');
            body.set('search', payload);
            navigator.sendBeacon('filter.php', body);
            if (done) done();
            return;
        }
        $.ajax({
            url: 'filter.php',
            method: 'POST',
            data: { action: 'saveLastSearch', search: payload },
            complete: function () {
                if (done) done();
            }
        });
    }

    function scheduleSaveLastSearch() {
        if (suppressLastSearchSave || applyingSavedState || !isUserLoggedIn || !useLastSearch) {
            return;
        }
        clearTimeout(lastSearchTimer);
        lastSearchTimer = setTimeout(function () {
            saveLastSearchNow();
        }, 800);
    }
    
    // NEW: Smart AND/OR visibility
    function updateLogicVisibility() {
        $('.search-boxes .excel-row').each(function(index) {
            var $row = $(this);
            var $logic = $row.find('.logic-select');
            var currentLogic = $logic.val(); // Remember current selection
            if (index === 0) {
                $logic.hide();
                return;
            }
            // Always show AND/OR on rows 2+
            $logic.show();
            // Only rebuild if empty or missing options
            if ($logic.find('option').length === 0) {
                $logic.append('<option value="AND">AND</option>');
                $logic.append('<option value="OR">OR</option>');
            }
            // Restore previous selection (default to AND if none)
            if (currentLogic === 'OR' || currentLogic === 'AND') {
                $logic.val(currentLogic);
            } else {
                $logic.val('AND');
            }
        });
    }

function resetFilters() {
    $('.search-boxes').html(`
        <div class="excel-row">
            <div class="excel-cell term-select-cell">
                <select class="term-select" name="term[]">
                    <option value="" selected>STEP 1: Select a Filter</option>
                    <option value="All">All</option>
                    <option value="name">Name</option>
                    <option value="stars_out_of_3">Stars out of 3</option>
                    <option value="adaption_of">Adaptation of</option>
                    <option value="base">Base</option>
                    <option value="characteristics">Characteristics</option>
                    <option value="color">Color</option>
                    <option value="family">Family</option>
                    <option value="garnish">Garnish</option>
                    <option value="glass">Glass</option>
                    <option value="ice">Ice</option>
                    <option value="ingredients">Ingredients</option>
                    <option value="instructions">Instructions</option>
                    <option value="last_date">Last Date</option>
                    <option value="mixer">Mixer</option>
                    <option value="num_ingredients">Number of Ingredients</option>
                    <option value="number_of_ratings">Number of Ratings</option>
                    <option value="volume">Volume</option>
                    <option value="abv">ABV</option>
                    <option value="cost">Cost</option>
                    <option value="servings">Servings</option>
                    <option value="shaken_stirred">Shaken/Stirred</option>
                    <option value="source">Source</option>
                    <option value="variations">Variations</option>
                </select>
            </div>
            <div class="excel-cell">
                <select class="operator-select" name="operator[]">
                    <option value="=" selected>=</option>
                    <option value="<>">≠</option>
                </select>
            </div>
            <div class="excel-cell">
                <input type="text" class="value-input" name="value[]" placeholder="STEP 2: Select or Type a Value">
            </div>
            <div class="excel-cell button-cell">
                <button class="add-box">+</button>
            </div>
            <div class="excel-cell button-cell">
                <button class="remove-box" style="display:none;">-</button>
            </div>
            <div class="excel-cell logic-cell">
                <select class="logic-select" name="logic[]" style="display:none;">
                    <option value="AND" selected>AND</option>
                    <option value="OR">OR</option>
                </select>
            </div>

            <!-- Recipe Scale input (left of Volume Unit) -->
            <div class="excel-cell recipe-scale-cell" style="margin-left: auto;">
                <div style="font-size: 0.75rem; color: #6c757d; margin-bottom: 1px;">Scale</div>
                <input type="number" id="recipe-scale-input" class="form-control form-control-sm"
                       step="any" min="0.01" value="1" style="font-size: 0.82rem;">
            </div>

            <!-- Volume Unit dropdown (left of Ingredients Order) -->
            <div class="excel-cell volume-unit-cell" style="margin-left: auto;">
                <div style="font-size: 0.75rem; color: #6c757d; margin-bottom: 1px;">Volume Unit</div>
                <select id="volume-unit-select" class="form-select form-select-sm">
                    <option value="oz" selected>Oz</option>
                    <option value="ml">mL</option>
                    <option value="l">L</option>
                    <option value="p">P</option>
                    <option value="g">G</option>
                </select>
            </div>

            <!-- Ingredients Order dropdown -->
            <div class="excel-cell ingredients-order-cell">
                <div style="font-size: 0.75rem; color: #6c757d; margin-bottom: 1px;">Ingredients Order</div>
                <select id="ingredients-order-select" class="form-select form-select-sm">
                    <option value="Recipe" selected>Recipe</option>
                    <option value="Vol Asc">Vol Asc</option>
                    <option value="Vol Desc">Vol Desc</option>
                    <option value="Cost Asc">Cost Asc</option>
                    <option value="Cost Desc">Cost Desc</option>
                    <option value="Price Asc">Price Asc</option>
                    <option value="Price Desc">Price Desc</option>
                    <option value="Alpha Asc">Alpha Asc</option>
                    <option value="Alpha Desc">Alpha Desc</option>
                </select>
            </div>
    `);

    // Re-attach the change handler for the Ingredients Order dropdown after reset
    // (this is needed because we rebuilt the HTML)
    $('#ingredients-order-select').on('change', function () {
        ingredientsOrder = $(this).val();
        if (currentRecipeData) {
            renderIngredientsTable(currentRecipeData);
        }
    });

    // Re-attach Volume Unit handler after reset
    $('#volume-unit-select').on('change', function () {
        volumeUnit = $(this).val();
        if (currentRecipeData) {
            renderIngredientsTable(currentRecipeData);
        }
    });

    // Re-attach scale handler after reset
    $('#recipe-scale-input').off('input change').on('input change', function () {
        var raw = $(this).val().trim();
        var num = parseFloat(raw);
        if (raw === '' || isNaN(num) || num <= 0) {
            $(this).addClass('scale-invalid');
            return;
        }
        $(this).removeClass('scale-invalid');
        currentScale = num;
        if (currentRecipeData) {
            renderIngredientsTable(currentRecipeData);
        }
    });
    // Restore current values after the HTML was rebuilt
    $('#volume-unit-select').val(volumeUnit);
    $('#recipe-scale-input').val(currentScale);

    // Keep the current selection if the user already changed it
    $('#volume-unit-select').val(volumeUnit);

    updateOperatorSelect($('.search-boxes .excel-row:first'), '');
    updateValueInput($('.search-boxes .excel-row:first'), '');
    updateLogicVisibility();
    updateNames();
}

$(document).on('click', '.add-box', function() {
    var newBox = $('.search-boxes .excel-row:first').clone(true);
    newBox.find('.value-input').val('');
    newBox.find('.remove-box').show();
    newBox.find('.add-box').text('+');
    newBox.find('.term-select').val('');

    // Remove the three special controls so they only appear on the first row
    newBox.find('.recipe-scale-cell, .volume-unit-cell, .ingredients-order-cell').remove();

    $(this).closest('.excel-row').after(newBox);
    var term = newBox.find('.term-select').val();
    updateOperatorSelect(newBox, term);
    updateValueInput(newBox, term);
    updateLogicVisibility();
    updateAllBelow(newBox);
});

    $(document).on('click', '.remove-box', function() {
        if ($('.search-boxes .excel-row').length > 1) {
            pendingFilterChange = true; // Reset name/source because filters changed
            var $row = $(this).closest('.excel-row');
            $row.remove();
            updateLogicVisibility();
           
            // DO NOT rebuild all dropdowns — this was wiping values!
            // Just update the results
            updateNames();
        }
    });
    $(document).on('change', '.term-select', function() {
        var $row = $(this).closest('.excel-row');
        var term = $(this).val();
        $row.removeData('pendingValue');
        updateOperatorSelect($row, term);
        updateValueInput($row, term, '', false);
        updateLogicVisibility();
        // DO NOT call updateAllBelow() here
        // Changing the term is NOT a filter change yet
        // Only selecting a VALUE should trigger name update
    });
    $(document).on('change', '.operator-select', function() {
        var $row = $(this).closest('.excel-row');
        updateAllBelow($row);
    });
    $(document).on('change', '.value-input', function() {
    pendingFilterChange = true; // <-- Mark that a real change happened
    var $row = $(this).closest('.excel-row');
    $row.removeData('pendingValue');
    updateAllBelow($row);
    });
    $(document).on('change', '.logic-select', function() {
    pendingFilterChange = true; // <-- AND/OR is a real change
    var $row = $(this).closest('.excel-row');
    updateAllBelow($row);
    });
    // When user changes AND/OR dropdown, refresh the value dropdown immediately
    $(document).on('change', '.logic-select', function() {
        var $row = $(this).closest('.excel-row');
        var term = $row.find('.term-select').val();
        if (term) {
            updateValueInput($row, term);
        }
    });
    function updateAllBelow($startRow) {
        var foundStart = $startRow.length === 0;
        $('.search-boxes .excel-row').each(function() {
            if ($(this).is($startRow)) {
                foundStart = true;
                return true;
            }
            if (foundStart) {
                var term = $(this).find('.term-select').val();
                updateValueInput($(this), term);
            }
        });
        updateNames();
    }

function updateNames() {
    var user = $('#user-select').val();
    var filters = getFilters();
    var shouldRebuildNames = pendingFilterChange;
    // FIX: Skip reset if loading from URL params
    if (window.skipNameReset) {
        // Still fetch/update counts/names, but don't clear dropdown
        console.log('Fetching names with user:', user, 'filters:', filters);
        $.ajax({
            url: 'filter.php',
            method: 'GET',
            data: {
                action: 'getNames',
                user: user,
                filters: JSON.stringify(filters)
            },
            dataType: 'json',
            success: function(data) {
                console.log('Names data:', data);
                if (Array.isArray(data)) {
                    var nameSelect = $('#name-select');
                    var currentName = nameSelect.val();
                    // Add any new names that aren't already in the list
                    data.forEach(function(name) {
                        if (name && !nameSelect.find('option[value="' + name + '"]').length) {
                            nameSelect.append($('<option>').val(name).text(name));
                        }
                    });
                    $('#name-count').text(data.length);
                    // Restore current selection if still valid
                    if (currentName && data.includes(currentName)) {
                        nameSelect.val(currentName);
                    }
                    // If only one result, auto-select it
                    else if (data.length === 1) {
                        nameSelect.val(data[0]).trigger('change');
                    }
                } else {
                    console.error('Expected array, got:', data);
                    $('#name-select').html('<option value="">Error loading names</option>');
                    $('#name-count').text('0');
                    $('#recipe_details').empty();
                }
            },
            error: function(jqXHR, textStatus, errorThrown) {
                console.error('Names AJAX failed:', textStatus, errorThrown);
                $('#name-select').html('<option value="">Error loading names</option>');
                $('#name-count').text('0');
                $('#recipe_details').empty();
            }
        });
    } else {
        // Original logic with resets
        // Reset name/source if filters were actually changed (not just adding blank row)
        if (shouldRebuildNames) {
            $('#name-select').val('').trigger('change');
            $('#source-select').html('<option value="">STEP 4: Select a Source</option>');
            $('#source-count').text('');
            $('#recipe_details').empty();
            pendingFilterChange = false;
        }
        if (filters.length === 0) {
            $('#name-select').html('<option value="">STEP 3: Select a Name</option>');
            $('#name-count').text('');
            return;
        }
        console.log('Fetching names with user:', user, 'filters:', filters);
        $.ajax({
            url: 'filter.php',
            method: 'GET',
            data: {
                action: 'getNames',
                user: user,
                filters: JSON.stringify(filters)
            },
            dataType: 'json',
            success: function(data) {
                console.log('Names data:', data);
                if (Array.isArray(data)) {
                    var nameSelect = $('#name-select');
                    var currentName = nameSelect.val();
                    // Only fully rebuild the name list if a real filter value changed
                    // (not just when user picks a term in a new row)
                    if (shouldRebuildNames || !currentName) {
                        nameSelect.empty();
                        nameSelect.append('<option value="">STEP 3: Select a Name</option>');
                    }
                    // Add any new names that aren't already in the list
                    data.forEach(function(name) {
                        if (name && !nameSelect.find('option[value="' + name + '"]').length) {
                            nameSelect.append($('<option>').val(name).text(name));
                        }
                    });
                    // Remove names no longer valid (only if filter actually changed)
                    if (shouldRebuildNames) {
                        nameSelect.find('option:not(:first)').each(function() {
                            var val = $(this).val();
                            if (val && !data.includes(val)) {
                                $(this).remove();
                            }
                        });
                    }
                    $('#name-count').text(data.length);
                    // Restore current selection if still valid
                    if (currentName && data.includes(currentName)) {
                        nameSelect.val(currentName);
                    }
                    // If only one result, auto-select it
                    else if (data.length === 1) {
                        nameSelect.val(data[0]).trigger('change');
                    }
                    // If current name is no longer valid due to real filter change
                    else if (shouldRebuildNames && currentName && !data.includes(currentName)) {
                        nameSelect.val('').trigger('change');
                        $('#source-select').html('<option value="">STEP 4: Select a Source</option>');
                        $('#source-count').text('');
                        $('#recipe_details').empty();
                    }
                } else {
                    console.error('Expected array, got:', data);
                    $('#name-select').html('<option value="">Error loading names</option>');
                    $('#name-count').text('0');
                    $('#recipe_details').empty();
                }
            },
            error: function(jqXHR, textStatus, errorThrown) {
                console.error('Names AJAX failed:', textStatus, errorThrown);
                $('#name-select').html('<option value="">Error loading names</option>');
                $('#name-count').text('0');
                $('#recipe_details').empty();
            }
        });
    }
}
    function updateSources() {
        var name = $('#name-select').val();
        var user = $('#user-select').val();
        var filters = getFilters();
        if (!name) {
            console.log('No name selected, skipping sources update');
            $('#source-select').html('<option value="">STEP 4: Select a Source</option>');
            $('#source-count').text('');
            $('#recipe_details').empty();
            return;
        }
        console.log('Fetching sources with name:', name, 'user:', user, 'filters:', filters);
        $.ajax({
            url: 'filter.php',
            method: 'GET',
            data: {
                action: 'getSources',
                name: name,
                user: user,
                filters: JSON.stringify(filters)
            },
            dataType: 'json',
            success: function(data) {
                console.log('Sources data:', data);
                if (Array.isArray(data)) {
                    var sourceSelect = $('#source-select');
                    sourceSelect.empty();
                    if (data.length > 1) {
                        sourceSelect.append('<option value="">STEP 4: Select a Source</option>');
                    }
                    data.forEach(function(source) {
                        sourceSelect.append($('<option>').val(source).text(source));
                    });
                    var count = data.length;
                    $('#source-count').text(count);
                    if (count === 1) {
                        sourceSelect.val(data[0]);
                        console.log('Single source found, calling updateRecipeDetails()');
                        updateRecipeDetails();
                    } else {
                        console.log('Multiple sources found, waiting for user selection');
                        $('#recipe_details').empty();
                    }
                } else {
                    console.error('Expected array, got:', data);
                    $('#source-select').html('<option value="">Error loading sources</option>');
                    $('#source-count').text('0');
                    $('#recipe_details').empty();
                }
            },
            error: function(jqXHR, textStatus, errorThrown) {
                console.error('Sources AJAX failed:', textStatus, errorThrown);
                $('#source-select').html('<option value="">Error loading sources</option>');
                $('#source-count').text('0');
                $('#recipe_details').empty();
            }
        });
    }


function parseVolume(volumeStr) {
    if (!volumeStr) return { numeric: 0, unit: '', display: '' };

    // Handle bare special units like "Top", "Splash", "Rinse" that have no number
    const lowered = volumeStr.toLowerCase().trim();
    if (unitConversions.hasOwnProperty(lowered)) {
        return {
            numeric: unitConversions[lowered],
            unit: lowered,
            display: volumeStr
        };
    }

    const match = volumeStr.match(/^([\d.]+)\s*(\w+)?$/);
    if (!match) return { numeric: 0, unit: '', display: volumeStr };
    const numeric = parseFloat(match[1]) || 0;
    const originalUnit = match[2] || '';
    const unit = originalUnit.toLowerCase();
    let display = volumeStr;
    if (unit === 'oz') {
        display = numeric.toFixed(2);
    } else if (originalUnit) {
        display = match[1] + ' ' + originalUnit;
    } else {
        display = numeric.toFixed(2);
    }
    const conversionFactor = unitConversions[unit] ?? 1.0;
    return { numeric: numeric * conversionFactor, unit: unit, display: display };
}

function getColor(value, min, max) {
    if (min === max) return '';
    // Cap at the provided max so anything >= max gets the same full color
    var capped = Math.min(value, max);
    var ratio = (capped - min) / (max - min);
    // Hue: 0° = red → 120° = green (smooth red-orange-yellow-green)
    var hue = ratio * 120;
    // Tweak saturation/lightness as needed for readability on your table background
    return `hsl(${hue}, 70%, 55%)`;
}

    function getRatingColor(rating) {
        const colors = {
            '1': '#ff0000',
            '2': '#ff6666',
            '3': '#ffff00',
            '4': '#66ff66',
            '5': '#00ff00'
        };
        return colors[rating] || '#e0e0e0';
    }

function updateRateDrinkSection() {
    // No longer needed – visibility and enabled state are now controlled
    // exclusively by isUserLoggedIn inside updateRecipeDetails().
    // Left as a no-op so existing calls do not break.
}

function updateRatingDisplay(stars, last_date) {
    var ratingBgColor = getRatingColor(stars);
    var displayValue = formatStarsValue(stars);
    var starsHtml = stars
        ? '<span style="background-color:' + ratingBgColor + '; color: #000000;">' + makeFilterLink(displayValue, 'stars_out_of_3') + '</span>'
        : 'Not rated';
    $('#stars-display').html(starsHtml);
    $('#last-date-display').html(last_date ? makeFilterLink(last_date, 'last_date') : 'Not set');
    $('#stars-select').val(stars || '');
    var now = new Date();
    var today = now.getFullYear() + '-' + 
                String(now.getMonth() + 1).padStart(2, '0') + '-' + 
                String(now.getDate()).padStart(2, '0');
    $('#last-date-input').val(today);
}

    function loadRandomRecipe() {
        var user = $('#user-select').val();
        var filters = getFilters();
        console.log('Fetching random recipe with user:', user, 'filters:', filters);
        $.ajax({
            url: 'filter.php',
            method: 'GET',
            data: {
                action: 'getRandomRecipe',
                user: user,
                filters: JSON.stringify(filters)
            },
            dataType: 'json',
            success: function(data) {
                console.log('Random recipe:', data);
                if (data && data.Name && data.Source) {
                    $('#name-select').empty().append('<option value="' + data.Name + '">' + data.Name + '</option>').val(data.Name).trigger('change');
                    $('#name-count').text('1');
                    $('#source-select').empty().append('<option value="' + data.Source + '">' + data.Source + '</option>').val(data.Source);
                    $('#source-count').text('1');
                    updateRecipeDetails();
                } else {
                    console.error('Invalid random recipe data:', data);
                    alert('No recipes match your filters.');
                }
            },
            error: function(jqXHR, textStatus, errorThrown) {
                console.error('Random recipe AJAX failed:', textStatus, errorThrown);
                alert('Error fetching random recipe.');
            }
        });
    }

function loadFromUrl() {
    const urlParams = new URLSearchParams(window.location.search);
    let filters = [];
    // FIX: Parse individual params
    let index = 0;
    while (urlParams.has(`term${index}`)) {
        const term = decodeURIComponent(urlParams.get(`term${index}`));  // Decode for safety
        const operator = urlParams.get(`operator${index}`);  // Already decoded correctly now
        const value = decodeURIComponent(urlParams.get(`value${index}`));
        const logic = urlParams.get(`logic${index}`) || 'AND';
        if (term && operator && value) {
            const f = { term, operator, value };
            if (index > 0) f.logic = logic;
            filters.push(f);
        }
        index++;
    }
    const name = decodeURIComponent(urlParams.get('name') || '');
    const source = decodeURIComponent(urlParams.get('source') || '');

    // Only force "All Users" when the page was loaded from a shared link
    // (i.e. the URL contains recipe or filter parameters).
    // On a normal login / normal page load, leave the logged-in username selected.
    let hasRecipeParams = name || source;
    let hasFilterParams = false;
    let indexCheck = 0;
    while (urlParams.has(`term${indexCheck}`)) {
        hasFilterParams = true;
        break;
    }

    var urlUser = urlParams.get('user') || '';
    if (urlUser) {
        $('#user-select').val(urlUser);
        if (typeof updateUserSelectHighlight === 'function') {
            updateUserSelectHighlight();
        }
    } else if (hasRecipeParams) {
        // Shared recipe link with no user param → keep existing public-share behavior
        $('#user-select').val('All').trigger('change');
    }

    // FIX: Handle recipe FIRST – populate dropdowns before any resets
    if (hasRecipeParams) {
        // Populate name-select with the name option
        let $nameSelect = $('#name-select');
        $nameSelect.empty().append('<option value="">STEP 3: Select a Name</option>');
if (name) {
    // Safe way to create option (handles apostrophes and special characters correctly)
    const $opt = $('<option></option>').attr('value', name).text(name);
    $nameSelect.append($opt);
    $nameSelect.val(name);
}
        // Load sources immediately
        updateSources();  // This will populate source-select
        // Defer source selection to after sources load (async)
// Defer source selection to after sources load (async)
setTimeout(() => {
    if (source && $('#source-select').find(`option[value="${source}"]`).length > 0) {
        $('#source-select').val(source).trigger('change');
    } else if (source) {
        // Fallback: force the value even if option doesn't exist yet
        $('#source-select').val(source).trigger('change');
    }
}, 250);
    }

    // Then handle filters (if no recipe)
    if (filters.length > 0 && !hasRecipeParams) {
        resetFilters();
        const $firstRow = $('.search-boxes .excel-row:first');
        const first = filters[0];
        $firstRow.find('.term-select').val(first.term);
        updateOperatorSelect($firstRow, first.term);
        $firstRow.find('.operator-select').val(first.operator);
        // FIX: Pass initialValue for restore
        updateValueInput($firstRow, first.term, first.value);
        console.log('Set filter row:', { term: first.term, operator: first.operator, value: first.value }); // Debug
        for (let i = 1; i < filters.length; i++) {
            var newBox = $('.search-boxes .excel-row:first').clone(true);
            newBox.find('.recipe-scale-cell, .volume-unit-cell, .ingredients-order-cell').remove();
            newBox.find('.remove-box').show();
            newBox.find('.add-box').text('+');
            newBox.find('.term-select').val('');
            newBox.removeData('pendingValue');
            newBox.find('.value-input').removeData('choices');
            $('.search-boxes .excel-row:last').after(newBox);
            const filt = filters[i];
            newBox.find('.term-select').val(filt.term);
            updateOperatorSelect(newBox, filt.term);
            newBox.find('.operator-select').val(filt.operator);
            updateValueInput(newBox, filt.term, filt.value, false);
            newBox.find('.logic-select').val(filt.logic || 'AND');
        }
        updateLogicVisibility();
    }

    // Finally, update names (with flag to skip reset)
    window.skipNameReset = hasRecipeParams || filters.length > 0;  // Global flag for updateNames
    loadTotalCocktails();
    updateNames();
}

$(document).on('click', '.ratings-history-link', function(e) {
    e.preventDefault();
    var name = $(this).data('name');
    var source = $(this).data('source');
    var user = $('#user-select').val() || 'All';

    $.ajax({
        url: 'filter.php',
        method: 'GET',
        data: { action: 'getRatingHistory', name: name, source: source, user: user },
        dataType: 'json',
        success: function(rows) {
            $('#ratingsHistoryTitle').text('Ratings History for: ' + name + ' - ' + source);

            var html = '<div class="d-flex fw-bold border-bottom pb-1 mb-1"><div style="width:100px">Date</div><div style="width:70px">Rating</div>';
            if (user === 'All') html += '<div>User</div>';
            html += '</div>';

            if (!rows || !rows.length) {
                html += '<div class="text-muted">No ratings.</div>';
            } else {
                rows.forEach(function(r) {
                    html += '<div class="d-flex py-1 border-bottom">';
                    html += '<div style="width:100px">' + (r.last_date || '') + '</div>';
                    html += '<div style="width:70px">' + (r.stars_out_of_3 || '') + '</div>';
                    if (user === 'All') html += '<div>' + (r.username || '') + '</div>';
                    html += '</div>';
                });
            }
            $('#ratingsHistoryBody').html(html);

            var modal = new bootstrap.Modal(document.getElementById('ratingsHistoryModal'));
            modal.show();
        },
        error: function() {
            alert('Could not load ratings history.');
        }
    });
});

    $(document).on('click', '#save-rating', function() {
        var name = $('#name-select').val();
        var source = $('#source-select').val();
        var stars = $('#stars-select').val();
        var last_date = $('#last-date-input').val();
    
        // Non-admins always rate as themselves; admin uses the filter User dropdown
        var targetUser = isAdmin ? $('#user-select').val() : loggedInUserName;
    
        // Validation before opening the modal
        if (!stars) {
            alert('Please select stars.');
            return;
        }
        if (!last_date) {
            alert('Please select a last date.');
            return;
        }
        if (isAdmin && (!targetUser || targetUser === 'All')) {
            alert('Please select a specific user in the User: dropdown before saving a rating.');
            return;
        }
    
        // Populate the confirmation modal
        $('#confirm-recipe-name').text(name || '');
        $('#confirm-recipe-source').text(source || '');
        $('#confirm-rating-value').text(stars);
        $('#confirm-rating-date').text(last_date);
        $('#rating-confirm-error').hide().text('');
    
        // Highlight when admin is rating for someone else
        if (isAdmin && targetUser !== loggedInUserName) {
            $('#confirm-target-username').text(targetUser);
            $('#confirm-on-behalf').show();
        } else {
            $('#confirm-on-behalf').hide();
        }
    
        // Prevent changes while the modal is open
        $('#stars-select, #last-date-input').prop('disabled', true);
    
        // Show the modal
        var modal = new bootstrap.Modal(document.getElementById('ratingConfirmModal'));
        // Position near the Save Rating button (mobile only)
        if (window.innerWidth < 768) {
            var btn = document.getElementById('save-rating');
            var rect = btn.getBoundingClientRect();
            var dialog = document.querySelector('#ratingConfirmModal .modal-dialog');
            var gap = 8;
            // Force a layout measurement if the dialog isn’t visible yet
            var dialogHeight = dialog.offsetHeight || 220;
            var top = rect.top - dialogHeight - gap;
            if (top < 8) top = 8;
            dialog.style.setProperty('top', top + 'px', 'important');
            dialog.style.setProperty('bottom', 'auto', 'important');
        }
        modal.show();
    });

    // Confirm button inside the modal
    $(document).on('click', '#confirm-save-rating-btn', function() {
        var name = $('#name-select').val();
        var source = $('#source-select').val();
        var stars = $('#stars-select').val();
        var last_date = $('#last-date-input').val();
    
        // Non-admins always rate as themselves; admin uses the filter User dropdown
        var targetUser = isAdmin ? $('#user-select').val() : loggedInUserName;
    
        if (!isUserLoggedIn || !loggedInUserId || !loggedInUserName) {
            $('#rating-confirm-error').text('You must be logged in to save a rating.').show();
            return;
        }
        if (isAdmin && (!targetUser || targetUser === 'All')) {
            $('#rating-confirm-error').text('Please select a specific user in the User: dropdown.').show();
            return;
        }
    
        var $error = $('#rating-confirm-error');
        $error.hide().text('');
    
        $.ajax({
            url: 'filter.php',
            method: 'POST',
            data: {
                action: 'saveRating',
                name: name,
                source: source,
                stars: stars,
                last_date: last_date,
                target_username: targetUser
            },
            dataType: 'json',
            success: function(response) {
                console.log('Save rating response:', response);
                if (response.success) {
                    // Close modal and update display (no success alert)
                    var modalEl = document.getElementById('ratingConfirmModal');
                    var modal = bootstrap.Modal.getInstance(modalEl);
                    if (modal) modal.hide();
    
                    updateRatingDisplay(stars, last_date);
                    // Re-enable the controls
                    $('#stars-select, #last-date-input').prop('disabled', false);
                } else {
                    // Keep modal open and show error
                    $error.text('Failed to save rating: ' + (response.error || 'Unknown error')).show();
                }
            },
            error: function(jqXHR, textStatus, errorThrown) {
                console.error('Save rating AJAX failed:', textStatus, errorThrown);
                $error.text('Error saving rating. Please try again.').show();
            }
        });
    });

    // When the modal is closed (Cancel or X), re-enable the controls
    $('#ratingConfirmModal').on('hidden.bs.modal', function () {
        $('#stars-select, #last-date-input').prop('disabled', false);
    });

// ===== Profile Modal =====
$(document).on('click', '#open-profile-modal', function(e) {
    e.preventDefault();
    if (!isUserLoggedIn) return;

    $('#profile-username').val(loggedInUserName || '');
    $('#profile-email').val(loggedInUserEmail || '');
    // Checkbox is checked when we WANT to show (do_not_show_username === 0)
    $('#profile-show-ratings').prop('checked', loggedInDoNotShowUsername === 0);
    $('#profile-error').hide().text('');

    // Show warning if current name looks like an email
    if (loggedInUserName && loggedInUserName.indexOf('@') !== -1) {
        $('#profile-email-warning').show();
    } else {
        $('#profile-email-warning').hide();
    }

    var modal = new bootstrap.Modal(document.getElementById('profileModal'));
    refreshDefaultsSummary();
    $('#profile-defaults-status').hide().text('');    
    modal.show();
});

$(document).on('click', '#profile-save-btn', function() {
    var newName = $('#profile-username').val().trim();
    var showPublicly = $('#profile-show-ratings').is(':checked'); // true = show → do_not_show_username = 0
    var $error = $('#profile-error');

    $error.hide().text('');

    if (!newName) {
        $error.text('Display name cannot be empty.').show();
        return;
    }
    if (newName.length > 50) {
        $error.text('Display name cannot be longer than 50 characters.').show();
        return;
    }
    if (newName.indexOf('@') !== -1) {
        $error.text('Usernames cannot include the symbol “@”. Please choose a different name.').show();
        return;
    }

    $.ajax({
        url: 'filter.php',
        method: 'POST',
        data: {
            action: 'updateUserProfile',
            user_id: loggedInUserId,
            new_username: newName,
            do_not_show_username: showPublicly ? 0 : 1
        },
        dataType: 'json',
        success: function(response) {
            if (response.success) {
                // Update client-side variables
                loggedInUserName = response.new_username;
                loggedInDoNotShowUsername = response.do_not_show_username;

                // Update the navbar link text
                $('#open-profile-modal').text(response.new_username);

                // Update the User: dropdown
                var $select = $('#user-select');
                var oldName = $select.val();
                $select.find('option:not([value="All"])').remove();
                (response.usernames || []).forEach(function(name) {
                    $select.append($('<option>').val(name).text(name));
                });
                // Keep selection if possible
                if (oldName === 'All' || (response.usernames || []).includes(oldName)) {
                    $select.val(oldName);
                } else {
                    $select.val(response.new_username);
                }

                // Close modal
                var modalEl = document.getElementById('profileModal');
                var modal = bootstrap.Modal.getInstance(modalEl);
                if (modal) {
                    modal.hide();
                } else {
                    $(modalEl).modal('hide');
                }
            } else {
                $error.text(response.error || 'Failed to save profile.').show();
            }
        },
        error: function() {
            $error.text('Error saving profile. Please try again.').show();
        }
    });
});

$(document).on('click', '#profile-save-defaults-btn', function () {
    if (!isUserLoggedIn) return;
    var $status = $('#profile-defaults-status');
    $status.hide();
    $.ajax({
        url: 'filter.php',
        method: 'POST',
        data: {
            action: 'saveUserDefaults',
            defaults: JSON.stringify(collectCurrentDefaults())
        },
        dataType: 'json',
        success: function (response) {
            if (response.success) {
                userDefaults = response.defaults;
                refreshDefaultsSummary();
                $status.removeClass('text-danger').addClass('text-success')
                    .text('Defaults saved.').show();
            } else {
                $status.removeClass('text-success').addClass('text-danger')
                    .text(response.error || 'Failed to save defaults.').show();
            }
        },
        error: function () {
            $status.removeClass('text-success').addClass('text-danger')
                .text('Error saving defaults. Please try again.').show();
        }
    });
});

$(document).on('click', '#profile-clear-defaults-btn', function () {
    if (!isUserLoggedIn) return;
    var $status = $('#profile-defaults-status');
    $status.hide();
    $.ajax({
        url: 'filter.php',
        method: 'POST',
        data: { action: 'clearUserDefaults' },
        dataType: 'json',
        success: function (response) {
            if (response.success) {
                userDefaults = null;
                refreshDefaultsSummary();
                $status.removeClass('text-danger').addClass('text-success')
                    .text('Defaults cleared. Reset or reopen / to use the blank start.').show();
            } else {
                $status.removeClass('text-success').addClass('text-danger')
                    .text(response.error || 'Failed to clear defaults.').show();
            }
        },
        error: function () {
            $status.removeClass('text-success').addClass('text-danger')
                .text('Error clearing defaults. Please try again.').show();
        }
    });
});

$(document).on('change', '#profile-last-known-search', function () {
    if (!isUserLoggedIn) return;
    var enabled = $(this).is(':checked');
    var $status = $('#profile-defaults-status');
    $.ajax({
        url: 'filter.php',
        method: 'POST',
        data: { action: 'setUseLastSearch', enabled: enabled ? 1 : 0 },
        dataType: 'json',
        success: function (response) {
            if (response.success) {
                useLastSearch = !!response.use_last_search;
                if (useLastSearch) {
                    saveLastSearchNow();
                }
                $status.removeClass('text-danger').addClass('text-success')
                    .text(useLastSearch ? 'Last Known Search is on.' : 'Last Known Search is off.')
                    .show();
            } else {
                $('#profile-last-known-search').prop('checked', !!useLastSearch);
                $status.removeClass('text-success').addClass('text-danger')
                    .text(response.error || 'Could not update Last Known Search.').show();
            }
        },
        error: function () {
            $('#profile-last-known-search').prop('checked', !!useLastSearch);
            $status.removeClass('text-success').addClass('text-danger')
                .text('Error updating Last Known Search.').show();
        }
    });
});

$(document).on('filtersChanged change', '#user-select, #name-select, #source-select, #volume-unit-select, #ingredients-order-select, #recipe-scale-input', function () {
    scheduleSaveLastSearch();
});

$(window).on('pagehide', function () {
    saveLastSearchNow();
});

$(document).on('click', 'a[href="/auth/logout.php"]', function (e) {
    if (!isUserLoggedIn || !useLastSearch) return;
    e.preventDefault();
    var href = this.href;
    saveLastSearchNow(function () {
        window.location.href = href;
    });
    setTimeout(function () {
        window.location.href = href;
    }, 800);
});

$('#user-select').on('change', function() {
    $('.search-boxes .excel-row').each(function() {
        var term = $(this).find('.term-select').val();
        updateValueInput($(this), term);
    });
    var hasUserDependentFilters = false;
    $('.search-boxes .excel-row').each(function() {
        var term = $(this).find('.term-select').val();
        if (term === 'stars_out_of_3' || term === 'last_date' || term === 'number_of_ratings') {
            hasUserDependentFilters = true;
            return false; // Break loop
        }
    });
    var currentName = $('#name-select').val();
    var currentSource = $('#source-select').val();
    loadTotalCocktails();
    if (hasUserDependentFilters) {
        pendingFilterChange = true;   // force full rebuild of #name-select
        updateNames(function() {
            if (currentName && $('#name-select option[value="' + currentName + '"]').length) {
                $('#name-select').val(currentName);
                updateSources(function() {
                    if (currentSource && $('#source-select option[value="' + currentSource + '"]').length) {
                        $('#source-select').val(currentSource);
                        updateRecipeDetails();
                    }
                });
            }
        });
    } else if (currentName && currentSource) {
        updateRecipeDetails();
    }
    if ($('#rate-drink-row').length) {
        updateRateDrinkSection();
    }
});

// Force the User dropdown to the logged-in username on page load
// and highlight it when "All Users" is selected
function updateUserSelectHighlight() {
    var $select = $('#user-select');
    if ($select.val() === 'All') {
        $select.addClass('all-users-selected');
    } else {
        $select.removeClass('all-users-selected');
    }
}

if (isUserLoggedIn && loggedInUserName) {
    $('#user-select').val(loggedInUserName);
}
updateUserSelectHighlight();

// Keep the highlight in sync when the user changes the dropdown
$('#user-select').on('change', function () {
    updateUserSelectHighlight();
});


$('#name-select').off('change').on('change', updateSources);
$('#source-select').off('change').on('change', updateRecipeDetails);

// NEW: Re-sort ingredients immediately when the user changes the Ingredients Order dropdown
$(document).on('change', '#ingredients-order-select', function () {
    ingredientsOrder = $(this).val();
    if (currentRecipeData) {
        renderIngredientsTable(currentRecipeData);
    }
});

// NEW: Convert displayed volumes when unit changes
$(document).on('change', '#volume-unit-select', function () {
    volumeUnit = $(this).val();
    if (currentRecipeData) {
        renderIngredientsTable(currentRecipeData);
    }
});

// NEW: Recipe scale input – apply scale or show red warning
$(document).on('input change', '#recipe-scale-input', function () {
    var raw = $(this).val().trim();
    var num = parseFloat(raw);

    if (raw === '' || isNaN(num) || num <= 0) {
        // Invalid → keep previous valid scale and highlight red
        $(this).addClass('scale-invalid');
        return;
    }

    // Valid
    $(this).removeClass('scale-invalid');
    currentScale = num;

    if (currentRecipeData) {
        renderIngredientsTable(currentRecipeData);
    }
});

    $('#lucky-button').on('click', loadRandomRecipe);
    
$('#reset-button').on('click', function() {
    suppressLastSearchSave = true;
    clearTimeout(lastSearchTimer);
    resetFilters();
    if (isUserLoggedIn) {
        applySiteBlankDisplayPrefs();
    }
    loadTotalCocktails();
    $('#name-select').html('<option value="">STEP 3: Select a Name</option>');
    $('#source-select').html('<option value="">STEP 4: Select a Source</option>');
    $('#recipe_details').empty();
    setTimeout(function () {
        suppressLastSearchSave = false;
    }, 1200);
});

function generateCurrentUrl() {
    const filters = getFilters();
    let name = $('#name-select').val() || '';
    let source = $('#source-select').val() || '';

    // Aggressive decode to prevent double-encoding no matter where the value came from
    const decodeIfNeeded = (val) => {
        if (!val) return '';
        try {
            // Decode repeatedly until it's clean (handles multiple layers of encoding)
            let decoded = val;
            while (/%[0-9A-Fa-f]{2}/.test(decoded)) {
                decoded = decodeURIComponent(decoded);
            }
            return decoded;
        } catch (e) {
            return val;
        }
    };

    name = decodeIfNeeded(name);
    source = decodeIfNeeded(source);

    const params = new URLSearchParams();

    if ((!name || !source) && filters.length > 0) {
        filters.forEach((f, index) => {
            params.set(`term${index}`, encodeURIComponent(f.term));
            params.set(`operator${index}`, f.operator);
            params.set(`value${index}`, encodeURIComponent(f.value));
            if (index > 0 && f.logic) {
                params.set(`logic${index}`, encodeURIComponent(f.logic));
            }
        });
    }

    if (name)  params.set('name', encodeURIComponent(name));
    if (source) params.set('source', encodeURIComponent(source));

    const base = window.location.origin + window.location.pathname;
    return params.toString() ? `${base}?${params.toString()}` : base;
}

function makeFilterLink(text, term) {
    if (!text) return '';
    return String(text).split(',')
        .map(val => val.trim())
        .filter(val => val.length > 0)
        .map(val => {
            let linkValue = val;
            if (term === 'stars_out_of_3') {
                const num = parseFloat(val);
                if (!isNaN(num) && isFinite(num)) {
                    linkValue = String(Math.round(num));   // 4.00 → "4", 2.50 → "3", 2.4 → "2", 2.6 → "3"
                }
            }
            const params = new URLSearchParams();
            params.set('term0', term);
            params.set('operator0', '=');
            params.set('value0', linkValue);
            var currentUser = $('#user-select').val();
            if (currentUser) {
                params.set('user', currentUser);
            }
            const url = window.location.origin + window.location.pathname + '?' + params.toString();
            return `<a href="${url}" target="_blank" rel="noopener noreferrer">${val}</a>`;
        })
        .join(', ');
}

function makeGoogleSearchLink(displayText, searchTerm) {
    if (!displayText) return '';
    if (!searchTerm) return displayText;
    var url = 'https://www.google.com/search?q=' + encodeURIComponent(searchTerm);
    return `<a href="${url}" target="_blank" rel="noopener noreferrer">${displayText}</a>`;
}
$('#copy-permalink').off('click').on('click', async function () {
    const link = generateCurrentUrl();
    const nameVal = $('#name-select').val() || '';
    const sourceVal = $('#source-select').val() || '';

    // Build a nice title for the share sheet / preview
    const shareTitle = (nameVal && sourceVal)
        ? `${nameVal} from ${sourceVal} — No-Nonsense Cocktails`
        : 'No-Nonsense Cocktails';

    // Try Web Share API first (best experience on iOS/Android)
    if (navigator.share) {
        try {
            await navigator.share({
                title: shareTitle,
                text: shareTitle,
                url: link
            });
            return; // User successfully shared via native share sheet
        } catch (err) {
            // User cancelled the share sheet or an error occurred.
            // Fall through to clipboard fallback.
        }
    }

    // Fallback: Copy only the clean URL to clipboard
    // (This avoids the "paste into browser → Google search" problem)
    try {
        await navigator.clipboard.writeText(link);
        const message = (nameVal && sourceVal)
            ? `Link for “${nameVal}” copied!`
            : 'Link copied to clipboard!';
        alert(message);
    } catch (err) {
        alert('Copy failed. Here is the link:\n' + link);
    }
});

    $('#create-qr-code').off('click').on('click', function () {
        const link = generateCurrentUrl();
        $('#qr-code').empty();
        new QRCode(document.getElementById('qr-code'), {
            text: link,
            width: 256,
            height: 256,
            colorDark: "#000000",
            colorLight: "#ffffff",
            correctLevel: QRCode.CorrectLevel.H
        });
        $('#qr-code-popup').show();
    });
    $('#close-qr-code').on('click', function() {
        $('#qr-code-popup').hide();
    });
    
    loadUnitConversions(function() {
        loadFromUrl();
        var urlParams = new URLSearchParams(window.location.search);
        var restoredFromUrl = urlParams.has('term0') || !!(urlParams.get('name') || urlParams.get('source'));
        if (!restoredFromUrl && isUserLoggedIn && useLastSearch && lastSearch) {
            applyLastSearch();
        } else if (!restoredFromUrl && isUserLoggedIn && userDefaults) {
            applyUserDefaults();
        } else if (!urlParams.has('term0')) {
            updateOperatorSelect($('.search-boxes .excel-row:first'), $('.term-select').val());
            updateValueInput($('.search-boxes .excel-row:first'), $('.term-select').val());
        }
        updateLogicVisibility();
        if (restoredFromUrl) {
            scheduleSaveLastSearch();
        }

        // Force profile modal if logged-in user still has an @ in their display name
        if (isUserLoggedIn && loggedInUserName && loggedInUserName.indexOf('@') !== -1) {
            setTimeout(function () {
                $('#open-profile-modal').trigger('click');
            }, 400);
        }
    });

function formatStarsValue(stars) {
    if (!stars) return 'Not rated';
    const num = parseFloat(stars);
    if (isNaN(num) || !isFinite(num)) {
        return stars;   // 'Revisit', 'Next', 'TBD', or any other non-numeric status
    }
    // Original numeric formatting (preserved exactly)
    let str = num.toFixed(4);
    const [intPart, decPart] = str.split('.');
    let trimmed = decPart.replace(/0+$/, '');
    if (trimmed.length === 0) trimmed = '00';
    else if (trimmed.length === 1) trimmed += '0';
    return intPart + '.' + trimmed;
}

function updateRecipeDetails() {
    var name = $('#name-select').val();
    var source = $('#source-select').val();
    var user = $('#user-select').val();
    if (name && source) {
        $.ajax({
            url: 'filter.php',
            method: 'GET',
            data: { action: 'getRecipeDetails', name: name, source: source, user: user },
            dataType: 'json',
            success: function(data) {
                if (data && typeof data === 'object') {
                    currentRecipeData = data;
                    // Set scale box to the recipe’s Servings (or 1 if missing/invalid)
                    var servings = parseFloat(data.Servings);
                    if (isNaN(servings) || servings <= 0) servings = 1;
                    originalServings = servings;
                    currentScale = servings;
                    $('#recipe-scale-input').val(servings).removeClass('scale-invalid');
                    
                    // Store the current recipe's ID in the hidden field
                    document.getElementById('current-recipe-id').value = data.ID;
                    var now = new Date();
                    var today = now.getFullYear() + '-' + 
                        String(now.getMonth() + 1).padStart(2, '0') + '-' + 
                        String(now.getDate()).padStart(2, '0');

                    var detailsHtml = `
                        <div class="card-body">
                            <div class="excel-row">
                                <div class="excel-cell label-cell">Name</div>
                                <div class="excel-cell content-cell"><strong>${makeFilterLink(data.Name || '', 'name')}</strong></div>
                            </div>

                            <div class="excel-row">
                              <div class="excel-cell label-cell">
                                  ${(data.stars_out_of_3 && data.stars_out_of_3 !== 'TBD')
                                      ? `<a href="#" class="ratings-history-link" data-name="${String(data.Name || '').replace(/"/g, '&quot;')}" data-source="${String(data.Source || '').replace(/"/g, '&quot;')}">Stars Out of 3</a>`
                                      : 'Stars Out of 3'}
                              </div>
                              <div class="excel-cell content-cell" id="stars-display">${data.stars_out_of_3 ? makeFilterLink(formatStarsValue(data.stars_out_of_3), 'stars_out_of_3') : 'Not rated'}</div>
                              <div class="excel-cell label-cell rate-control">Rate this Drink:</div>
                              <div class="excel-cell rate-control">
                                  <select id="stars-select">
                                      <option value="">Select Stars</option>
                                      <option value="1">1</option>
                                      <option value="2">2</option>
                                      <option value="3">3</option>
                                      <option value="4">4</option>
                                      <option value="5">5</option>
                                      <option value="Next">Next</option>
                                      <option value="Revisit">Revisit</option>
                                      <option value="TBD">TBD</option>
                                  </select>
                              </div>
                          </div>

                            <div class="excel-row">
                                <div class="excel-cell label-cell">Last Date</div>
                                <div class="excel-cell content-cell" id="last-date-display">${data.last_date ? makeFilterLink(data.last_date, 'last_date') : 'Not set'}</div>
                                <div class="excel-cell rate-control"><input type="date" id="last-date-input" value="${today}" max="${today}"></div>
                                <div class="excel-cell rate-control"><button id="save-rating" class="btn btn-success btn-sm">Save Rating</button></div>
                            </div>

                            <div class="excel-row"><div class="excel-cell label-cell">Source</div><div class="excel-cell content-cell">${makeFilterLink(data.Source || '', 'source')}</div></div>
                            <div class="excel-row"><div class="excel-cell label-cell">Page</div><div class="excel-cell content-cell">${data.Page || ''}</div></div>
                            <div class="excel-row"><div class="excel-cell label-cell">Shaken/Stirred</div><div class="excel-cell content-cell">${makeFilterLink(data['Shaken/Stirred'] || '', 'shaken_stirred')}</div></div>
                            <div class="excel-row"><div class="excel-cell label-cell">Ice</div><div class="excel-cell content-cell">${makeFilterLink(data.Ice || '', 'ice')}</div></div>
                            <div class="excel-row"><div class="excel-cell label-cell">Glass</div><div class="excel-cell content-cell">${makeFilterLink(data.Glass || '', 'glass')}</div></div>
                            <div class="excel-row"><div class="excel-cell label-cell">Garnish</div><div class="excel-cell content-cell">${makeFilterLink(data.Garnish || '', 'garnish')}</div></div>
                            <div class="excel-row"><div class="excel-cell label-cell">Notes</div><div class="excel-cell content-cell">${makeFilterLink(data.Instructions || '', 'instructions')}</div></div>
                            <div class="excel-row"><div class="excel-cell label-cell">Servings</div><div class="excel-cell content-cell">${makeFilterLink(data.Servings || '', 'servings')}</div></div>
                            <div class="excel-row"><div class="excel-cell label-cell">Equiv # of Drinks</div><div class="excel-cell content-cell" id="equiv-drinks-display">${data.equiv_drinks || '0.00'}</div></div>
                            <div class="excel-row"><div class="excel-cell label-cell">Base</div><div class="excel-cell content-cell">${makeFilterLink(data.Base || '', 'base')}</div></div>
                            <div class="excel-row"><div class="excel-cell label-cell">Family</div><div class="excel-cell content-cell">${makeFilterLink(data.Family || '', 'family')}</div></div>
                            <div class="excel-row"><div class="excel-cell label-cell">Link</div><div class="excel-cell content-cell"><a href="${data.Link || '#'}" target="_blank">${data.Link || ''}</a></div></div>
                            <div class="excel-row"><div class="excel-cell label-cell">Mixer</div><div class="excel-cell content-cell">${makeFilterLink(data.Mixer || '', 'mixer')}</div></div>
                            <div class="excel-row"><div class="excel-cell label-cell">Color</div><div class="excel-cell content-cell">${makeFilterLink(data.Color || '', 'color')}</div></div>
                            <div class="excel-row"><div class="excel-cell label-cell">Characteristics</div><div class="excel-cell content-cell">${makeFilterLink(data.Characteristics || '', 'characteristics')}</div></div>
                            <div class="excel-row"><div class="excel-cell label-cell">Adaptation of</div><div class="excel-cell content-cell">${makeFilterLink(data['Adaptation of'] || '', 'name')}</div></div>
                            <div class="excel-row"><div class="excel-cell label-cell">Variations</div><div class="excel-cell content-cell">${makeFilterLink(data.Variations || '', 'name')}</div></div>

                            <div class="mt-3">
                                <table class="ingredient-table">
                                    <thead>
                                        <tr>
                                            <th>#</th>
                                            <th>Ingredient</th>
                                            <th>Vol Oz</th>
                                            <th>% Vol</th>
                                            <th>ABV</th>
                                            <th>% ABV</th>
                                            <th>Cost</th>
                                            <th>% Cost</th>
                                        </tr>
                                    </thead>
                                    <tbody></tbody>
                                </table>
                            </div>
                        </div>
                    `;

                    $('#recipe_details').html(detailsHtml);
                    renderIngredientsTable(data);
                    if (data.stars_out_of_3) $('#stars-select').val(data.stars_out_of_3);

                    // Visibility & enabled state controlled solely by login status
                    if (isUserLoggedIn) {
                        $('.rate-control').show();
                        $('#stars-select, #last-date-input, #save-rating').prop('disabled', false);
                    } else {
                        $('.rate-control').hide();
                    }
                }
            }
        });
    }
}

// Convert a volume that is already in ounces to the currently selected display unit
function convertVolumeFromOz(oz, unit) {
    if (oz === null || oz === undefined || isNaN(oz)) return '';
    const n = parseFloat(oz);
    switch (unit) {
        case 'ml': return (n * 29.5735).toFixed(3);          // 1 oz ≈ 29.5735 mL
        case 'l':  return (n / 33.814).toFixed(3);           // 1 L ≈ 33.814 oz
        case 'p':  return (n / 16).toFixed(3);               // 1 US pint = 16 oz
        case 'g':  return (n / 128).toFixed(3);              // 1 US gallon = 128 oz
        case 'oz':
        default:   return n.toFixed(3);
    }
}

function getVolumeHeaderLabel(unit) {
    switch (unit) {
        case 'ml': return 'Vol mL';
        case 'l':  return 'Vol L';
        case 'p':  return 'Vol P';
        case 'g':  return 'Vol G';
        default:   return 'Vol Oz';
    }
}

function renderIngredientsTable(data) {
    // Scale factor relative to the original Servings
    var scaleFactor = currentScale / originalServings;
    if (!isFinite(scaleFactor) || scaleFactor <= 0) scaleFactor = 1;

    // Prefer the rich data already calculated by the backend
    var ingredients = [];
    if (data.parsed_ingredients && Array.isArray(data.parsed_ingredients) && data.parsed_ingredients.length > 0) {
        ingredients = data.parsed_ingredients.map(function(ing) {
            // Parse original cost number from the "$X.XX" string the backend sends
            var costNum = 0;
            if (ing.cost && typeof ing.cost === 'string') {
                var cleaned = ing.cost.replace(/[^0-9.]/g, '');
                costNum = parseFloat(cleaned) || 0;
            } else if (typeof ing.cost_num === 'number') {
                costNum = ing.cost_num;
            }

            return {
                name: ing.name,
                volume: ing.quantity,
                numericVolume: (ing.volume_oz || 0) * scaleFactor,   // scaled oz
                originalCost: costNum,
                numericCost: costNum * scaleFactor,                  // scaled cost
                pricePerOz: (ing.volume_oz > 0 && costNum > 0) ? (costNum / ing.volume_oz) : 0,
                abv: ing.abv || '',
                abvPercent: ing.abv_percent || '',
                costPercent: ing.cost_percent || '',
                vol_percent: ing.vol_percent || ''
            };
        });
    } else {
        // Fallback: old client-side volume-only parse
        ingredients = (data.Ingredients || '').split(';').filter(Boolean).map(function(ingredient) {
            var parts = ingredient.split(':');
            var name = parts[0] ? parts[0].trim() : '';
            var volumeStr = parts.length === 2 ? parts[1].trim() : '';
            var parsed = parseVolume(volumeStr);
            return {
                name: name,
                volume: parsed.display,
                numericVolume: parsed.numeric * scaleFactor,
                originalCost: 0,
                numericCost: 0,
                pricePerOz: 0,
                abv: '',
                abvPercent: '',
                costPercent: '',
                vol_percent: ''
            };
        });
    }

    // Apply sort order (still based on the scaled numeric values)
    if (ingredientsOrder === 'Vol Desc') {
        ingredients.sort(function(a, b) {
            return b.numericVolume - a.numericVolume || a.name.localeCompare(b.name);
        });
    } else if (ingredientsOrder === 'Vol Asc') {
        ingredients.sort(function(a, b) {
            return a.numericVolume - b.numericVolume || a.name.localeCompare(b.name);
        });
    } else if (ingredientsOrder === 'Alpha Asc') {
        ingredients.sort(function(a, b) {
            return a.name.localeCompare(b.name);
        });
    } else if (ingredientsOrder === 'Alpha Desc') {
        ingredients.sort(function(a, b) {
            return b.name.localeCompare(a.name);
        });
    } else if (ingredientsOrder === 'Cost Asc') {
        ingredients.sort(function(a, b) {
            return a.numericCost - b.numericCost || a.name.localeCompare(b.name);
        });
    } else if (ingredientsOrder === 'Cost Desc') {
        ingredients.sort(function(a, b) {
            return b.numericCost - a.numericCost || a.name.localeCompare(b.name);
        });
    } else if (ingredientsOrder === 'Price Asc') {
    ingredients.sort(function(a, b) {
        return a.pricePerOz - b.pricePerOz || a.name.localeCompare(b.name);
        });
    } else if (ingredientsOrder === 'Price Desc') {
    ingredients.sort(function(a, b) {
        return b.pricePerOz - a.pricePerOz || a.name.localeCompare(b.name);
        });    
    }

    // Update the Volume column header
    var $th = $('#recipe_details .ingredient-table thead th').eq(2);
    if ($th.length) {
        $th.text(getVolumeHeaderLabel(volumeUnit));
    }

    var tbodyHtml = '';
    ingredients.forEach(function(ingredient, index) {
        // ---------- Volume display logic ----------
        var displayVolume;
        var originalQty = (ingredient.volume || '').toString().trim();
        var scaledOz = ingredient.numericVolume;          // already includes scaleFactor
        var lowerQty = originalQty.toLowerCase();

        // Bare units
        var bareConvertUnits = ['top', 'splash', 'gallon'];   // convert under certain scale conditions
        var isBareConvert = bareConvertUnits.indexOf(lowerQty) !== -1;
        var isRinse = (lowerQty === 'rinse');

        // Pure numeric / oz?
        var isPureNumericOrOz = /^[\d.]+\s*(oz)?$/i.test(originalQty) || originalQty === '';

        // Helper: format a scaled number cleanly
        function formatScaledNumber(n) {
            if (Math.abs(n - Math.round(n)) < 1e-9) return String(Math.round(n));
            return parseFloat(n.toFixed(3)).toString();
        }

        // Helper: pick singular or plural form
        function getCorrectUnitForm(unitWord, num) {
            var lower = unitWord.toLowerCase();
            var isExactlyOne = Math.abs(num - 1) < 1e-9;

            if (isExactlyOne) {
                // want singular
                return unitPluralMap[lower] && lower.endsWith('s') ? unitPluralMap[lower] : unitWord;
                // if the map has the plural→singular entry, use it; otherwise keep original
            } else {
                // want plural
                return unitPluralMap[lower] && !lower.endsWith('s') ? unitPluralMap[lower] : unitWord;
            }
        }

        if (isRinse) {
            // Rinse never changes
            displayVolume = originalQty;

        } else if (isPureNumericOrOz) {
            // Normal numeric / oz amounts
            displayVolume = convertVolumeFromOz(scaledOz, volumeUnit);

        } else if (isBareConvert) {
            // Top / Splash / Gallon
            if (scaleFactor === 1) {
                displayVolume = originalQty;
            } else if (scaleFactor > 1) {
                // only convert if the scaled volume is large enough
                displayVolume = (scaledOz >= 0.25)
                    ? convertVolumeFromOz(scaledOz, volumeUnit)
                    : originalQty;
            } else {
                // scale < 1 → always convert to numeric
                displayVolume = convertVolumeFromOz(scaledOz, volumeUnit);
            }

        } else {
            // Mixed units (1 Dash, 2 tsp, 0.5 Chunk, etc.)
            var match = originalQty.match(/^(\d+(?:\.\d+)?)\s*(.+)$/i);

            if (!match) {
                // no leading number – just keep original
                displayVolume = originalQty;
            } else {
                var origNum = parseFloat(match[1]);
                var unitWord = match[2].trim();
                var newNum = origNum * scaleFactor;

                if (scaleFactor === 1) {
                    displayVolume = originalQty;
                } else if (scaledOz >= 0.25) {
                    // large enough → switch to pure numeric
                    displayVolume = convertVolumeFromOz(scaledOz, volumeUnit);
                } else {
                    // still small → keep as text with correct singular/plural
                    var displayNum = formatScaledNumber(newNum);
                    var displayUnit = getCorrectUnitForm(unitWord, newNum);
                    displayVolume = displayNum + ' ' + displayUnit;
                }
            }
        }
        // ---------- end volume display logic ----------
        
        // Format cost
        var displayCost = ingredient.numericCost > 0
            ? '$' + ingredient.numericCost.toFixed(2)
            : (ingredient.originalCost === 0 ? '' : '$0.00');

        var volColor = '';
        if (ingredient.vol_percent || (ingredient.numericVolume && data.totals)) {
            var pct = parseFloat((ingredient.vol_percent || '').replace('%',''));
            if (isNaN(pct) && ingredient.numericVolume && data.totals && data.totals.volume_oz) {
                // % Vol is independent of scale, so use original total
                pct = (ingredient.numericVolume / scaleFactor / parseFloat(data.totals.volume_oz)) * 100;
            }
            if (!isNaN(pct)) {
                volColor = `background-color: ${getColor(pct, 0, 60)};`;
            }
        }

        var abvPctColor = '';
        if (ingredient.abvPercent) {
            var abvPct = parseFloat(ingredient.abvPercent);
            if (!isNaN(abvPct)) {
                abvPctColor = `background-color: ${getColor(abvPct, 0, 60)};`;
            }
        }

        var costPctColor = '';
        if (ingredient.costPercent) {
            var costPct = parseFloat(ingredient.costPercent);
            if (!isNaN(costPct)) {
                costPctColor = `background-color: ${getColor(costPct, 0, 100)};`;
            }
        }

        var displayVolPct = ingredient.vol_percent || '';
        if (!displayVolPct && ingredient.numericVolume && data.totals && data.totals.volume_oz) {
            var p = (ingredient.numericVolume / scaleFactor / parseFloat(data.totals.volume_oz)) * 100;
            displayVolPct = p.toFixed(2) + '%';
            volColor = `background-color: ${getColor(p, 0, 60)};`;
        }

        tbodyHtml += `
            <tr>
                <td>${index + 1}</td>
                <td style="word-break: break-word; white-space: normal;">${makeFilterLink(ingredient.name, 'ingredients')}</td>
                <td class="text-end">${makeGoogleSearchLink(displayVolume, ingredient.name)}</td>
                <td class="text-end" style="${volColor}">${displayVolPct}</td>
                <td class="text-end">${ingredient.abv}</td>
                <td class="text-end" style="${abvPctColor}">${ingredient.abvPercent}</td>
                <td class="text-end">${displayCost}</td>
                <td class="text-end" style="${costPctColor}">${ingredient.costPercent}</td>
            </tr>`;
    });

    // Total row – scale volume and cost
    var totals = data.totals || {};
    var totalAbvColor = '';
    if (totals.abv_percent) {
        var tAbv = parseFloat(totals.abv_percent);
        if (!isNaN(tAbv)) {
            totalAbvColor = `background-color: ${getColor(tAbv, 0, 60)};`;
        }
    }

    var displayTotalVolume = convertVolumeFromOz(
        (parseFloat(totals.volume_oz) || 0) * scaleFactor,
        volumeUnit
    );

    var totalCostNum = 0;
    if (totals.cost && typeof totals.cost === 'string') {
        totalCostNum = parseFloat(totals.cost.replace(/[^0-9.]/g, '')) || 0;
    }
    var displayTotalCost = totalCostNum > 0
        ? '$' + (totalCostNum * scaleFactor).toFixed(2)
        : (totals.cost || '');

    tbodyHtml += `
        <tr>
            <td></td>
            <td><strong>Total</strong></td>
            <td class="text-end"><strong>${displayTotalVolume}</strong></td>
            <td class="text-end"><strong>${totals.vol_percent || '100.00%'}</strong></td>
            <td class="text-end"><strong>${totals.abv || ''}</strong></td>
            <td class="text-end" style="${totalAbvColor}"><strong>${totals.abv_percent || ''}</strong></td>
            <td class="text-end"><strong>${displayTotalCost}</strong></td>
            <td class="text-end"><strong>${totals.cost_percent || '100.0%'}</strong></td>
        </tr>`;

    $('#recipe_details .ingredient-table tbody').html(tbodyHtml);

    // Update Equiv # of Drinks to match the current scale
    var originalEquiv = parseFloat(data.equiv_drinks) || 0;
    var scaledEquiv = (originalEquiv * scaleFactor).toFixed(2);
    $('#equiv-drinks-display').text(scaledEquiv);
}

});
