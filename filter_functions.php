<?php
require_once 'db.php';
ini_set('display_errors', 0);
ini_set('display_startup_errors', 0);
error_reporting(E_ALL);
ini_set('log_errors', 1);

function getFilters() {
    return [
        'stars_out_of_3' => ['table' => 'ur', 'column' => 'stars_out_of_3', 'type' => 'string'],
        'adaption_of' => ['table' => 'r', 'column' => '`Adaptation of`', 'type' => 'string'],
        'base' => ['table' => 'r', 'column' => 'Base', 'type' => 'string'],
        'characteristics' => ['table' => 'r', 'column' => 'Characteristics', 'type' => 'string'],
        'color' => ['table' => 'r', 'column' => 'Color', 'type' => 'string'],
        'family' => ['table' => 'r', 'column' => 'Family', 'type' => 'string'],
        'garnish' => ['table' => 'r', 'column' => 'Garnish', 'type' => 'string'],
        'glass' => ['table' => 'r', 'column' => 'Glass', 'type' => 'string'],
        'ice' => ['table' => 'r', 'column' => 'Ice', 'type' => 'string'],
        'ingredients' => ['table' => 'r', 'column' => 'Ingredients', 'type' => 'string'],
        'instructions' => ['table' => 'r', 'column' => 'Instructions', 'type' => 'string'],
        'last_date' => ['table' => 'ur', 'column' => 'last_date', 'type' => 'date'],
        'mixer' => ['table' => 'r', 'column' => 'Mixer', 'type' => 'string'],
        'name' => ['table' => 'r', 'column' => 'Name', 'type' => 'string'],
        'num_ingredients' => ['table' => 'r', 'column' => 'Num_Ingredients', 'type' => 'numeric'],
        'number_of_ratings' => ['table' => 'ur', 'column' => null, 'type' => 'numeric'],
        'volume' => ['table' => 'r', 'column' => 'TotalVolume', 'type' => 'numeric'],
        'abv' => ['table' => 'r', 'column' => 'TotalABV', 'type' => 'numeric'],
        'cost' => ['table' => 'r', 'column' => 'TotalCost', 'type' => 'numeric'],
        'servings' => ['table' => 'r', 'column' => 'Servings', 'type' => 'numeric'],
        'shaken_stirred' => ['table' => 'r', 'column' => '`Shaken/Stirred`', 'type' => 'string'],
        'source' => ['table' => 'r', 'column' => 'Source', 'type' => 'string'],
        'variations' => ['table' => 'r', 'column' => 'Variations', 'type' => 'string']
    ];
}

function has_ur_filters($filters_data) {
    foreach ($filters_data as $filter) {
        $term = $filter['term'] ?? '';
        if ($term === 'stars_out_of_3' || $term === 'last_date' || $term === 'number_of_ratings') {
            return true;
        }
    }
    return false;
}

/* -------------------------------------------------------------------------
   NEW CLEAN FUNCTION – extracts distinct ingredient names only
   ------------------------------------------------------------------------- */
function getDistinctIngredientNames($conn, $user, $filters_data) {
    $filters = getFilters();
    $params = [];
    $where_clause = buildWhereClause($filters_data, $filters, $params, $user, $conn);
if ($user !== 'All') {
    $join = "LEFT JOIN (
                SELECT recipe_id, username, stars_out_of_3, last_date
                FROM user_ratings ur1
                WHERE last_date = (SELECT MAX(last_date) FROM user_ratings ur2 WHERE ur2.recipe_id = ur1.recipe_id AND ur2.username = ur1.username)
            ) ur ON r.ID = ur.recipe_id AND ur.username = :current_user";
} else {
    // Only include ratings from users who have not opted out of public display
    $join = "LEFT JOIN (
                SELECT ur1.recipe_id, ur1.username, ur1.stars_out_of_3, ur1.last_date
                FROM user_ratings ur1
                INNER JOIN users u ON u.id = ur1.user_id AND COALESCE(u.do_not_show_username, 0) = 0
                WHERE ur1.last_date = (SELECT MAX(ur2.last_date) FROM user_ratings ur2 WHERE ur2.recipe_id = ur1.recipe_id AND ur2.username = ur1.username)
            ) ur ON r.ID = ur.recipe_id";
}
    if ($user !== 'All') {
        $params[':current_user'] = $user;
    }
    $sql = "SELECT r.Ingredients
            FROM recipes r
            $join
            WHERE (COALESCE(r.Hide, 0) = 0 OR EXISTS (
                    SELECT 1 FROM user_ratings ur3 WHERE ur3.recipe_id = r.ID AND ur3.username = r.Source))
              AND r.Ingredients IS NOT NULL AND r.Ingredients != ''";
    if ($user === 'All') {
        if (has_ur_filters($filters_data) && $where_clause !== '1=1') {
            $sql .= " GROUP BY r.ID HAVING ($where_clause)";
        } else {
            if ($where_clause !== '1=1') {
                $sql .= " AND ($where_clause)";
            }
            $sql .= " GROUP BY r.ID";
        }
    } else {
        if ($where_clause !== '1=1') {
            $sql .= " AND ($where_clause)";
        }
    }
    $stmt = $conn->prepare($sql);
    foreach ($params as $k => $v) $stmt->bindValue($k, $v);
    $stmt->execute();
    $rows = $stmt->fetchAll(PDO::FETCH_COLUMN, 0);
    $names = [];
    foreach ($rows as $str) {
        $items = array_map('trim', explode(';', $str));
        foreach ($items as $item) {
            if ($item === '') continue;
            $parts = explode(':', $item, 2);
            $name = trim($parts[0]);
            if ($name && $name !== '0') $names[] = $name;
        }
    }
    $names = array_unique($names);

    // ----- NEW: also surface relevant Type values (except Base) and the 6 base spirits -----
    $extra = [];
    if (!empty($names)) {
        $placeholders = [];
        $name_params = [];
        foreach (array_values($names) as $i => $n) {
            $ph = ":n$i";
            $placeholders[] = $ph;
            $name_params[$ph] = $n;
        }
        $in_clause = implode(',', $placeholders);

        $sql_extra = "SELECT DISTINCT Type, Base FROM ingredients WHERE Name IN ($in_clause)";
        $stmt_extra = $conn->prepare($sql_extra);
        foreach ($name_params as $k => $v) {
            $stmt_extra->bindValue($k, $v);
        }
        $stmt_extra->execute();
        $extra_rows = $stmt_extra->fetchAll(PDO::FETCH_ASSOC);

        $allowed_bases_lower = ['brandy', 'gin', 'rum', 'tequila', 'vodka', 'whiskey'];

        foreach ($extra_rows as $row) {
            $type = trim($row['Type'] ?? '');
            $base = trim($row['Base'] ?? '');

            // Type values (skip the special 'Base' type itself)
            if ($type !== '' && strcasecmp($type, 'Base') !== 0) {
                $extra[] = $type;
            }
            // Only the six canonical base spirits
            if ($base !== '' && in_array(strtolower($base), $allowed_bases_lower, true)) {
                $extra[] = $base;   // keep the casing that is stored in the table
            }
        }
    }

    $all = array_unique(array_merge($names, $extra));
    sort($all);
    return $all;
    // ----- end new Type/Base dropdown values -----
}

/* -------------------------------------------------------------------------
   Original buildCondition (updated – remove special case for 'name' to use partial LIKE/NOT LIKE)
   ------------------------------------------------------------------------- */
function buildCondition($term, $operator, $value, &$params, $index, $filters, $user, $conn = null) {
    if ($term === 'All') {
        $all_conditions = [];
        foreach ($filters as $key => $filter) {
            if ($filter['table'] === 'r' && $filter['type'] === 'string') {
                $param_name = ':' . $key . $index;
                $params[$param_name] = "%$value%";
                $all_conditions[] = "{$filter['table']}.{$filter['column']} LIKE $param_name";
            }
        }
        return !empty($all_conditions) ? '(' . implode(' OR ', $all_conditions) . ')' : '1=1';
    }
    if (!array_key_exists($term, $filters)) {
        error_log(date('Y-m-d H:i:s') . " Invalid term: $term\n");
        return '1=1';
    }
    $table = $filters[$term]['table'];
    $column = $filters[$term]['column'];
    $type = $filters[$term]['type'] ?? 'string';
    $param_name = ':' . $term . $index;
    if ($table === 'ur' && $user === 'All') {
        if ($term === 'stars_out_of_3') {
            // Only count ratings from users who have not opted out
            if ($value === 'TBD') {
                if ($operator === '=') {
                    return "(COUNT(CASE WHEN ur.stars_out_of_3 REGEXP '^[0-9]+(\\.[0-9]+)?$' THEN 1 ELSE NULL END) = 0)";
                } elseif ($operator === '<>') {
                    return "(COUNT(CASE WHEN ur.stars_out_of_3 REGEXP '^[0-9]+(\\.[0-9]+)?$' THEN 1 ELSE NULL END) > 0)";
                } else {
                    return '1=0';
                }
            } elseif (!is_numeric($value)) {
                $params[$param_name] = $value;
                if ($operator === '=') {
                    return "(SUM(CASE WHEN ur.stars_out_of_3 = $param_name THEN 1 ELSE 0 END) = COUNT(ur.recipe_id) AND COUNT(ur.recipe_id) > 1)";
                } elseif ($operator === '<>') {
                    return "(SUM(CASE WHEN ur.stars_out_of_3 = $param_name THEN 1 ELSE 0 END) < COUNT(ur.recipe_id) OR COUNT(ur.recipe_id) <= 1)";
                } else {
                    return '1=0';
                }
            } else {
                $params[$param_name] = floatval($value);
                return "(AVG(CASE WHEN ur.stars_out_of_3 REGEXP '^[0-9]+(\\.[0-9]+)?$' THEN CAST(ur.stars_out_of_3 AS DECIMAL(10,4)) ELSE NULL END) $operator $param_name)";
            }
        } elseif ($term === 'last_date') {
            $params[$param_name] = date('Y-m-d', strtotime($value));
            return "(MAX(ur.last_date) $operator $param_name)";
        }
    } else {
        if ($term === 'stars_out_of_3') {
            if ($value === 'TBD' && $operator === '=') {
                return "($table.$column = 'TBD' OR $table.$column IS NULL)";
            } elseif ($value === 'TBD' && $operator === '<>') {
                return "($table.$column <> 'TBD' AND $table.$column IS NOT NULL)";
            } elseif (in_array($operator, ['>=', '<'])) {
                if (is_numeric($value)) {
                    $params[$param_name] = $value;
                    return "($table.$column REGEXP '^[0-9]+(\.[0-9]+)?$' AND CAST($table.$column AS DECIMAL) $operator $param_name)";
                } else {
                    return '1=0';
                }
            } else {
                $params[$param_name] = $value;
                return "$table.$column $operator $param_name";
            }
        } else {
            if ($type === 'string') {
                // ----- expanded ingredients matching (name + Type + Base) -----
                if ($term === 'ingredients' && $conn) {
                    // Always include the direct name match
                    $like_conditions = [];
                    $p0 = ':' . $term . $index . '_0';
                    $params[$p0] = "%$value%";
                    $like_conditions[] = "r.Ingredients LIKE $p0";

                    // Find every ingredient Name that should also match via Type or Base
                    try {
                        $stmt = $conn->prepare("
                            SELECT DISTINCT Name
                            FROM ingredients
                            WHERE Type LIKE :val
                               OR (Type = 'Base' AND Base LIKE :val2)
                        ");
                        $stmt->bindValue(':val',  "%$value%");
                        $stmt->bindValue(':val2', "%$value%");
                        $stmt->execute();
                        $extra_names = $stmt->fetchAll(PDO::FETCH_COLUMN, 0);
                    } catch (Exception $e) {
                        $extra_names = [];
                    }

                    $i = 1;
                    foreach ($extra_names as $extra_name) {
                        // Skip if it is essentially the same as the original value
                        if (strcasecmp($extra_name, $value) === 0) continue;
                        $p = ':' . $term . $index . '_' . $i;
                        $params[$p] = "%" . $extra_name . "%";
                        $like_conditions[] = "r.Ingredients LIKE $p";
                        $i++;
                    }

                    if ($operator === '=') {
                        return '(' . implode(' OR ', $like_conditions) . ')';
                    } elseif ($operator === '<>') {
                        // For exclusion we need AND NOT LIKE for every name
                        $not_conditions = array_map(function($c) {
                            return str_replace(' LIKE ', ' NOT LIKE ', $c);
                        }, $like_conditions);
                        return '(' . implode(' AND ', $not_conditions) . ')';
                    }
                }
                // ----- end expanded ingredients matching -----

                if ($term === 'source' && $operator === '=') {
                    $params[$param_name] = $value;
                    return "$table.$column = $param_name";
                }
                if ($term === 'source' && $operator === '<>') {
                    $params[$param_name] = $value;
                    return "$table.$column <> $param_name";
                }
                if ($operator === '=') {
                    $params[$param_name] = "%$value%";
                    return "$table.$column LIKE $param_name";
                } elseif ($operator === '<>') {
                    $params[$param_name] = "%$value%";
                    return "$table.$column NOT LIKE $param_name";
                }
            } elseif ($type === 'numeric') {
                $params[$param_name] = floatval($value);
                return "$table.$column $operator $param_name";
            } elseif ($type === 'date') {
                $params[$param_name] = date('Y-m-d', strtotime($value));
                return "$table.$column $operator $param_name";
            }
        }
    }
    return '1=1';
}

function resolveMostRecentDate($conn, $user, $other_filters) {
    $filters = getFilters();
    $params = [];
    $where_clause = buildWhereClause($other_filters, $filters, $params, $user, $conn);

    if ($user !== 'All') {
        $join = "LEFT JOIN (
                    SELECT recipe_id, username, stars_out_of_3, last_date
                    FROM user_ratings ur1
                    WHERE last_date = (SELECT MAX(last_date) FROM user_ratings ur2 WHERE ur2.recipe_id = ur1.recipe_id AND ur2.username = ur1.username)
                ) ur ON r.ID = ur.recipe_id AND ur.username = :mr_user";
        $params[':mr_user'] = $user;
    } else {
        $join = "LEFT JOIN (
                    SELECT ur1.recipe_id, ur1.username, ur1.stars_out_of_3, ur1.last_date
                    FROM user_ratings ur1
                    INNER JOIN users u ON u.id = ur1.user_id AND COALESCE(u.do_not_show_username, 0) = 0
                    WHERE ur1.last_date = (SELECT MAX(ur2.last_date) FROM user_ratings ur2 WHERE ur2.recipe_id = ur1.recipe_id AND ur2.username = ur1.username)
                ) ur ON r.ID = ur.recipe_id";
    }

    $base_where = "WHERE (COALESCE(r.Hide, 0) = 0 OR EXISTS (SELECT 1 FROM user_ratings ur3 WHERE ur3.recipe_id = r.ID AND ur3.username = r.Source))";

    if ($user === 'All') {
        $sql = "SELECT MAX(val) FROM (
                    SELECT MAX(ur.last_date) AS val
                    FROM recipes r
                    $join
                    $base_where
                    GROUP BY r.ID";
        $having = ["MAX(ur.last_date) IS NOT NULL"];
        if ($where_clause !== '1=1') {
            $having[] = "($where_clause)";
        }
        $sql .= " HAVING " . implode(' AND ', $having) . ") sub";
    } else {
        $sql = "SELECT MAX(ur.last_date)
                FROM recipes r
                $join
                $base_where";
        if ($where_clause !== '1=1') {
            $sql .= " AND ($where_clause)";
        }
    }

    $stmt = $conn->prepare($sql);
    foreach ($params as $key => $value) {
        $stmt->bindValue($key, $value);
    }
    $stmt->execute();
    $date = $stmt->fetchColumn();
    return $date ? date('Y-m-d', strtotime($date)) : null;
}

function buildNumberOfRatingsCondition($filters_data, $index, $resolved_by_index, &$params, $user, $operator, $value) {
    $param_name = ':nor_val_' . $index;
    $params[$param_name] = (float)$value;

    $conds = ["ur_count.recipe_id = r.ID"];

    if ($user !== 'All') {
        $up = ':nor_user_' . $index;
        $params[$up] = $user;
        $conds[] = "ur_count.username = $up";
    } else {
        $conds[] = "EXISTS (SELECT 1 FROM users u WHERE u.id = ur_count.user_id AND COALESCE(u.do_not_show_username, 0) = 0)";
    }

    // Apply every stars / last_date filter that appears above this row
    for ($j = 0; $j < $index; $j++) {
        $prior = $filters_data[$j];
        $pterm = $prior['term'] ?? '';
        $pop   = $prior['operator'] ?? '=';
        $pval  = $prior['value'] ?? '';

        if ($pterm === 'stars_out_of_3') {
            $sp = ':nor_stars_' . $index . '_' . $j;
            $params[$sp] = $pval;
            $conds[] = "ur_count.stars_out_of_3 $pop $sp";
        } elseif ($pterm === 'last_date') {
            $date_val = ($pval === 'Most Recent') ? ($resolved_by_index[$j] ?? null) : $pval;
            if ($date_val) {
                $dp = ':nor_date_' . $index . '_' . $j;
                $params[$dp] = $date_val;
                $conds[] = "ur_count.last_date $pop $dp";
            } else {
                $conds[] = "1=0";
            }
        }
    }

    $sub = "(SELECT COUNT(*) FROM user_ratings ur_count WHERE " . implode(' AND ', $conds) . ")";
    return "$sub $operator $param_name";
}

/* -------------------------------------------------------------------------
   Updated buildWhereClause – now builds sequentially with logic
   ------------------------------------------------------------------------- */
function buildWhereClause($filters_data, $filters, &$params, $user = '', $conn = null) {
    if (empty($filters_data)) {
        return '1=1';
    }

    $resolved_by_index = [];
    if ($conn) {
        foreach ($filters_data as $i => $filter) {
            if (($filter['term'] ?? '') !== 'last_date' || ($filter['value'] ?? '') !== 'Most Recent') {
                continue;
            }
            $above = [];
            for ($j = 0; $j < $i; $j++) {
                $prior = $filters_data[$j];
                if (($prior['term'] ?? '') === 'last_date' && ($prior['value'] ?? '') === 'Most Recent') {
                    if (!empty($resolved_by_index[$j])) {
                        $prior['value'] = $resolved_by_index[$j];
                    } else {
                        continue;
                    }
                }
                $above[] = $prior;
            }
            $resolved_by_index[$i] = resolveMostRecentDate($conn, $user, $above);
        }
    }

    $conditions = [];
    $prev_term = null;
    $prev_operator = null;
    foreach ($filters_data as $i => $filter) {
        $term = $filter['term'] ?? '';
        $operator = $filter['operator'] ?? '=';
        $value = $filter['value'] ?? '';
        $logic = isset($filter['logic']) ? strtoupper($filter['logic']) : null;
        if (!$term || $value === '') continue;

        if ($term === 'number_of_ratings') {
            $condition = buildNumberOfRatingsCondition($filters_data, $i, $resolved_by_index, $params, $user, $operator, $value);
        } elseif ($term === 'last_date' && $value === 'Most Recent') {
            $resolved_most_recent = $resolved_by_index[$i] ?? null;
            if (!$resolved_most_recent) {
                $condition = '0=1';
            } else {
                $condition = buildCondition($term, $operator, $resolved_most_recent, $params, $i, $filters, $user, $conn);
            }
        } else {
            $condition = buildCondition($term, $operator, $value, $params, $i, $filters, $user, $conn);
        }

        if ($condition === '1=1' || $condition === '1=0') continue;
        if (!empty($conditions) && $logic) {
            $conditions[] = $logic;
        }
        $conditions[] = "($condition)";
        $prev_term = $term;
        $prev_operator = $operator;
    }
    if (empty($conditions)) {
        return '1=1';
    }
    return implode(' ', $conditions);
}

/* -------------------------------------------------------------------------
   All other functions – 100% identical to your working v1.0 except:
   - getDistinctValues() now uses the new clean function for ingredients
   ------------------------------------------------------------------------- */
function getTotalCocktails($conn, $user, $filters_data) {
    $filters = getFilters();
    $params = [];
    $where_clause = buildWhereClause($filters_data, $filters, $params, $user, $conn);
if ($user !== 'All') {
    $join = "LEFT JOIN (
                SELECT recipe_id, username, stars_out_of_3, last_date
                FROM user_ratings ur1
                WHERE last_date = (SELECT MAX(last_date) FROM user_ratings ur2 WHERE ur2.recipe_id = ur1.recipe_id AND ur2.username = ur1.username)
            ) ur ON r.ID = ur.recipe_id AND ur.username = :current_user";
} else {
    // Only include ratings from users who have not opted out of public display
    $join = "LEFT JOIN (
                SELECT ur1.recipe_id, ur1.username, ur1.stars_out_of_3, ur1.last_date
                FROM user_ratings ur1
                INNER JOIN users u ON u.id = ur1.user_id AND COALESCE(u.do_not_show_username, 0) = 0
                WHERE ur1.last_date = (SELECT MAX(ur2.last_date) FROM user_ratings ur2 WHERE ur2.recipe_id = ur1.recipe_id AND ur2.username = ur1.username)
            ) ur ON r.ID = ur.recipe_id";
}
    if ($user !== 'All') {
        $params[':current_user'] = $user;
    }
    $base_where = "WHERE (COALESCE(r.Hide, 0) = 0 OR EXISTS (SELECT 1 FROM user_ratings ur3 WHERE ur3.recipe_id = r.ID AND ur3.username = r.Source))";
    if ($user === 'All' && has_ur_filters($filters_data)) {
        $inner_sql = "SELECT r.ID FROM recipes r $join $base_where GROUP BY r.ID HAVING ($where_clause)";
        $sql = "SELECT COUNT(*) as total FROM ($inner_sql) sub";
    } else {
        $sql = "SELECT COUNT(DISTINCT r.ID) as total FROM recipes r $join $base_where";
        if ($where_clause !== '1=1') {
            $sql .= " AND ($where_clause)";
        }
    }
    $stmt = $conn->prepare($sql);
    foreach ($params as $key => $value) $stmt->bindValue($key, $value);
    $stmt->execute();
    $total = $stmt->fetch(PDO::FETCH_ASSOC)['total'] ?? 0;
    return ['total' => $total];
}

function getDistinctValues($conn, $term, $user, $filters_data) {
    $filters = getFilters();
    if (!array_key_exists($term, $filters)) return [];
    if ($term === 'stars_out_of_3') {
        if ($user !== 'All') {
            $sql = "SELECT DISTINCT ur.stars_out_of_3
                    FROM user_ratings ur
                    WHERE ur.username = :current_user
                      AND ur.stars_out_of_3 IS NOT NULL";
            $stmt = $conn->prepare($sql);
            $stmt->bindValue(':current_user', $user);
            $stmt->execute();
            $values = $stmt->fetchAll(PDO::FETCH_COLUMN, 0);
            $sql_unrated = "SELECT 1 FROM recipes r
                            WHERE (COALESCE(r.Hide, 0) = 0 OR EXISTS (SELECT 1 FROM user_ratings ur3 WHERE ur3.recipe_id = r.ID AND ur3.username = r.Source))
                              AND NOT EXISTS (SELECT 1 FROM user_ratings ur4 WHERE ur4.recipe_id = r.ID AND ur4.username = :current_user)
                            LIMIT 1";
            $stmt_unrated = $conn->prepare($sql_unrated);
            $stmt_unrated->bindValue(':current_user', $user);
            $stmt_unrated->execute();
            if ($stmt_unrated->fetchColumn() && !in_array('TBD', $values)) {
                $values[] = 'TBD';
            }
            sort($values);
            return $values;
        } else {
            $values = ['1', '2', '3', '4', '5', '6', 'TBD', 'Revisit', 'Next'];
            sort($values);
            return $values;
        }
    }
    if ($term === 'ingredients') {
        return getDistinctIngredientNames($conn, $user, $filters_data);
    }
    $params = [];
    $where_clause = buildWhereClause($filters_data, $filters, $params, $user, $conn);
    $table = $filters[$term]['table'];
    $column = $filters[$term]['column'];
if ($user !== 'All') {
    $join = "LEFT JOIN (
                SELECT recipe_id, username, stars_out_of_3, last_date
                FROM user_ratings ur1
                WHERE last_date = (SELECT MAX(last_date) FROM user_ratings ur2 WHERE ur2.recipe_id = ur1.recipe_id AND ur2.username = ur1.username)
            ) ur ON r.ID = ur.recipe_id AND ur.username = :current_user";
} else {
    // Only include ratings from users who have not opted out of public display
    $join = "LEFT JOIN (
                SELECT ur1.recipe_id, ur1.username, ur1.stars_out_of_3, ur1.last_date
                FROM user_ratings ur1
                INNER JOIN users u ON u.id = ur1.user_id AND COALESCE(u.do_not_show_username, 0) = 0
                WHERE ur1.last_date = (SELECT MAX(ur2.last_date) FROM user_ratings ur2 WHERE ur2.recipe_id = ur1.recipe_id AND ur2.username = ur1.username)
            ) ur ON r.ID = ur.recipe_id";
}

    if ($user !== 'All') {
        $params[':current_user'] = $user;
    }
    $needs_aggregate = ($user === 'All' && $table === 'ur');
    if ($needs_aggregate) {
        if ($term === 'last_date') {
            $column_expr = "MAX(ur.last_date)";
        } 
    } else {
        $column_expr = "$table.$column";
    }
    $agg = "$column_expr AS val";
    $not_null = "$column_expr IS NOT NULL AND $column_expr != ''";
    $base_where = "WHERE (COALESCE(r.Hide, 0) = 0 OR EXISTS (SELECT 1 FROM user_ratings ur3 WHERE ur3.recipe_id = r.ID AND ur3.username = r.Source))";
    $order_dir = ($term === 'last_date') ? 'DESC' : 'ASC';
    if ($needs_aggregate || ($user === 'All' && has_ur_filters($filters_data))) {
        $inner_sql = "SELECT $agg FROM recipes r $join $base_where";
        $inner_sql .= " GROUP BY r.ID";
        $having_parts = [];
        if ($where_clause !== '1=1') {
            $having_parts[] = "($where_clause)";
        }
        $having_parts[] = "($not_null)";
        if (!empty($having_parts)) {
            $inner_sql .= " HAVING " . implode(' AND ', $having_parts);
        }
        $sql = "SELECT DISTINCT val FROM ($inner_sql) sub ORDER BY val $order_dir";
    } else {
        $sql = "SELECT DISTINCT $agg FROM recipes r $join $base_where";
        if ($where_clause !== '1=1') {
            $sql .= " AND ($where_clause)";
        }
        $sql .= " AND $not_null";
        $sql .= " ORDER BY val $order_dir";
    }
    $stmt = $conn->prepare($sql);
    foreach ($params as $key => $value) $stmt->bindValue($key, $value);
    $stmt->execute();
    $values = $stmt->fetchAll(PDO::FETCH_COLUMN, 0);
    if ($term === 'last_date') {
        $values = array_values(array_filter($values, function ($value) {
            return $value !== 'Most Recent';
        }));
        array_unshift($values, 'Most Recent');
    }
    return $values;
}

function getRandomRecipe($conn, $user, $filters_data) {
    $filters = getFilters();
    $params = [];
    $where_clause = buildWhereClause($filters_data, $filters, $params, $user, $conn);
if ($user !== 'All') {
    $join = "LEFT JOIN (
                SELECT recipe_id, username, stars_out_of_3, last_date
                FROM user_ratings ur1
                WHERE last_date = (SELECT MAX(last_date) FROM user_ratings ur2 WHERE ur2.recipe_id = ur1.recipe_id AND ur2.username = ur1.username)
            ) ur ON r.ID = ur.recipe_id AND ur.username = :current_user";
} else {
    // Only include ratings from users who have not opted out of public display
    $join = "LEFT JOIN (
                SELECT ur1.recipe_id, ur1.username, ur1.stars_out_of_3, ur1.last_date
                FROM user_ratings ur1
                INNER JOIN users u ON u.id = ur1.user_id AND COALESCE(u.do_not_show_username, 0) = 0
                WHERE ur1.last_date = (SELECT MAX(ur2.last_date) FROM user_ratings ur2 WHERE ur2.recipe_id = ur1.recipe_id AND ur2.username = ur1.username)
            ) ur ON r.ID = ur.recipe_id";
}
    if ($user !== 'All') {
        $params[':current_user'] = $user;
    }
    $base_where = "WHERE (COALESCE(r.Hide, 0) = 0 OR EXISTS (SELECT 1 FROM user_ratings ur3 WHERE ur3.recipe_id = r.ID AND ur3.username = r.Source))";
    if ($user === 'All' && has_ur_filters($filters_data)) {
        $inner_sql = "SELECT r.Name, r.Source FROM recipes r $join $base_where GROUP BY r.ID HAVING ($where_clause)";
        $sql = "SELECT Name, Source FROM ($inner_sql) sub ORDER BY RAND() LIMIT 1";
    } else {
        $sql = "SELECT r.Name, r.Source FROM recipes r $join $base_where";
        if ($where_clause !== '1=1') {
            $sql .= " AND ($where_clause)";
        }
        $sql .= " ORDER BY RAND() LIMIT 1";
    }
    $stmt = $conn->prepare($sql);
    foreach ($params as $key => $value) $stmt->bindValue($key, $value);
    $stmt->execute();
    return $stmt->fetch(PDO::FETCH_ASSOC) ?: [];
}

function getNames($conn, $user, $filters_data) {
    $filters = getFilters();
    $params = [];
    $where_clause = buildWhereClause($filters_data, $filters, $params, $user, $conn);
if ($user !== 'All') {
    $join = "LEFT JOIN (
                SELECT recipe_id, username, stars_out_of_3, last_date
                FROM user_ratings ur1
                WHERE last_date = (SELECT MAX(last_date) FROM user_ratings ur2 WHERE ur2.recipe_id = ur1.recipe_id AND ur2.username = ur1.username)
            ) ur ON r.ID = ur.recipe_id AND ur.username = :current_user";
} else {
    // Only include ratings from users who have not opted out of public display
    $join = "LEFT JOIN (
                SELECT ur1.recipe_id, ur1.username, ur1.stars_out_of_3, ur1.last_date
                FROM user_ratings ur1
                INNER JOIN users u ON u.id = ur1.user_id AND COALESCE(u.do_not_show_username, 0) = 0
                WHERE ur1.last_date = (SELECT MAX(ur2.last_date) FROM user_ratings ur2 WHERE ur2.recipe_id = ur1.recipe_id AND ur2.username = ur1.username)
            ) ur ON r.ID = ur.recipe_id";
}
    if ($user !== 'All') {
        $params[':current_user'] = $user;
    }
    $base_where = "WHERE (COALESCE(r.Hide, 0) = 0 OR EXISTS (SELECT 1 FROM user_ratings ur3 WHERE ur3.recipe_id = r.ID AND ur3.username = r.Source))";
    if ($user === 'All' && has_ur_filters($filters_data)) {
        $inner_sql = "SELECT r.Name FROM recipes r $join $base_where GROUP BY r.ID HAVING ($where_clause)";
        $sql = "SELECT DISTINCT Name FROM ($inner_sql) sub ORDER BY Name";
    } else {
        $sql = "SELECT DISTINCT r.Name FROM recipes r $join $base_where";
        if ($where_clause !== '1=1') {
            $sql .= " AND ($where_clause)";
        }
        $sql .= " ORDER BY r.Name";
    }
    $stmt = $conn->prepare($sql);
    foreach ($params as $key => $value) $stmt->bindValue($key, $value);
    $stmt->execute();
    return $stmt->fetchAll(PDO::FETCH_COLUMN, 0);
}

function getSources($conn, $name, $user, $filters_data) {
    if (!$name) return [];
    $filters = getFilters();
    $params = [':name' => $name];
    $where_clause = buildWhereClause($filters_data, $filters, $params, $user, $conn);
if ($user !== 'All') {
    $join = "LEFT JOIN (
                SELECT recipe_id, username, stars_out_of_3, last_date
                FROM user_ratings ur1
                WHERE last_date = (SELECT MAX(last_date) FROM user_ratings ur2 WHERE ur2.recipe_id = ur1.recipe_id AND ur2.username = ur1.username)
            ) ur ON r.ID = ur.recipe_id AND ur.username = :current_user";
} else {
    // Only include ratings from users who have not opted out of public display
    $join = "LEFT JOIN (
                SELECT ur1.recipe_id, ur1.username, ur1.stars_out_of_3, ur1.last_date
                FROM user_ratings ur1
                INNER JOIN users u ON u.id = ur1.user_id AND COALESCE(u.do_not_show_username, 0) = 0
                WHERE ur1.last_date = (SELECT MAX(ur2.last_date) FROM user_ratings ur2 WHERE ur2.recipe_id = ur1.recipe_id AND ur2.username = ur1.username)
            ) ur ON r.ID = ur.recipe_id";
}

    if ($user !== 'All') {
        $params[':current_user'] = $user;
    }
    $base_where = "WHERE r.Name = :name AND (COALESCE(r.Hide, 0) = 0 OR EXISTS (SELECT 1 FROM user_ratings ur3 WHERE ur3.recipe_id = r.ID AND ur3.username = r.Source))";
    if ($user === 'All' && has_ur_filters($filters_data)) {
        $inner_sql = "SELECT r.Source FROM recipes r $join $base_where GROUP BY r.ID HAVING ($where_clause)";
        $sql = "SELECT DISTINCT Source FROM ($inner_sql) sub";
    } else {
        $sql = "SELECT DISTINCT r.Source FROM recipes r $join $base_where";
        if ($where_clause !== '1=1') {
            $sql .= " AND ($where_clause)";
        }
    }
    $stmt = $conn->prepare($sql);
    foreach ($params as $key => $value) $stmt->bindValue($key, $value);
    $stmt->execute();
    return $stmt->fetchAll(PDO::FETCH_COLUMN, 0);
}

function getRecipeDetails($conn, $name, $source, $user) {
    if (!$name || !$source) return [];
    $sql = "SELECT ID FROM recipes WHERE Name = :name AND Source = :source";
    $stmt = $conn->prepare($sql);
    $stmt->bindValue(':name', $name);
    $stmt->bindValue(':source', $source);
    $stmt->execute();
    $recipe = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$recipe) return [];
    $recipe_id = $recipe['ID'];
    if ($user !== 'All') {
        $join = "LEFT JOIN (
                    SELECT recipe_id, username, stars_out_of_3, last_date
                    FROM user_ratings ur1
                    WHERE last_date = (SELECT MAX(last_date) FROM user_ratings ur2 WHERE ur2.recipe_id = ur1.recipe_id AND ur2.username = ur1.username)
                ) ur ON r.ID = ur.recipe_id AND ur.username = :current_user";
        $stars_select = "(SELECT stars_out_of_3 FROM user_ratings WHERE recipe_id = r.ID AND username = :current_user ORDER BY last_date DESC LIMIT 1) as stars_out_of_3";
        $last_date_select = "(SELECT last_date FROM user_ratings WHERE recipe_id = r.ID AND username = :current_user ORDER BY last_date DESC LIMIT 1) as last_date";
    } else {
        // Only include ratings from users who have not opted out of public display
        $join = "LEFT JOIN (
                    SELECT ur1.recipe_id, ur1.username, ur1.stars_out_of_3, ur1.last_date
                    FROM user_ratings ur1
                    INNER JOIN users u ON u.id = ur1.user_id AND COALESCE(u.do_not_show_username, 0) = 0
                    WHERE ur1.last_date = (SELECT MAX(ur2.last_date) FROM user_ratings ur2 WHERE ur2.recipe_id = ur1.recipe_id AND ur2.username = ur1.username)
                ) ur ON r.ID = ur.recipe_id";
        $stars_select = "
            CASE
                WHEN COUNT(ur.recipe_id) > 1 AND MAX(ur.stars_out_of_3) = MIN(ur.stars_out_of_3) AND MAX(ur.stars_out_of_3) NOT REGEXP '^[0-9]+(\\.[0-9]+)?$' THEN MAX(ur.stars_out_of_3)
                ELSE AVG(CASE WHEN ur.stars_out_of_3 REGEXP '^[0-9]+(\\.[0-9]+)?$' THEN CAST(ur.stars_out_of_3 AS DECIMAL(10,4)) ELSE NULL END)
            END as stars_out_of_3";
        $last_date_select = "MAX(ur.last_date) as last_date";
    }
    
    $sql = "SELECT r.*,
                   $stars_select,
                   $last_date_select
            FROM recipes r
            $join
            WHERE r.ID = :recipe_id
              AND (COALESCE(r.Hide, 0) = 0 OR EXISTS (SELECT 1 FROM user_ratings ur WHERE ur.recipe_id = r.ID AND ur.username = r.Source))";
    if ($user === 'All') {
        $sql .= " GROUP BY r.ID";
    }
    $stmt = $conn->prepare($sql);
    $stmt->bindValue(':recipe_id', $recipe_id);
    if ($user !== 'All') {
        $stmt->bindValue(':current_user', $user);
    }
    $stmt->execute();
    $recipe = $stmt->fetch(PDO::FETCH_ASSOC) ?: [];

    // Parse ingredients and calculate ABV / % ABV / Cost / % Cost
    if (!empty($recipe)) {
        $ingredients_str = $recipe['Ingredients'] ?? '';
        $parsed = [];
        $total_volume = 0.0;
        $conversions = getUnitConversions($conn);
        $special_units = ['top', 'splash', 'rinse'];
        $ingredient_list = array_map('trim', explode(';', $ingredients_str));

        foreach ($ingredient_list as $item) {
            if (!$item) continue;
            $parts = explode(':', $item, 2);
            $name = trim($parts[0]);
            if (count($parts) < 2) continue;
            $quantity_str = trim($parts[1]);
            $lowered = strtolower($quantity_str);
            $volume_oz = 0.0;
            $display_volume = $quantity_str;

            if (in_array($lowered, $special_units)) {
                $volume_oz = $conversions[$lowered] ?? 0.0;
            } else {
                if (preg_match('/^(\d+(?:\.\d+)?)(?:\s*([a-zA-Z]+))?$/', $lowered, $matches)) {
                    $amount = floatval($matches[1]);
                    $unit = isset($matches[2]) ? strtolower($matches[2]) : '';
                    $conversion = $conversions[$unit] ?? 1.0;
                    $volume_oz = $amount * $conversion;
                    $display_volume = ($unit === 'oz' || $unit === '') ? sprintf('%.3f', $amount) : $quantity_str;
                } elseif (preg_match('/^(\d+)\s*(\w+)$/', $lowered, $matches)) {
                    $amount = floatval($matches[1]);
                    $unit = strtolower($matches[2]);
                    $singular = preg_replace('/(es|s)$/', '', $unit);
                    $conversion = $conversions[$singular] ?? $conversions[$unit] ?? 1.0;
                    $volume_oz = $amount * $conversion;
                    $display_volume = $quantity_str;
                }
            }

            // Look up ingredient data
            $stmt_ing = $conn->prepare("SELECT ABV, Cost, Size_oz FROM ingredients WHERE Name = :name");
            $stmt_ing->bindValue(':name', $name);
            $stmt_ing->execute();
            $ing = $stmt_ing->fetch(PDO::FETCH_ASSOC);

            $abv_num = null;
            $cost_num = null;

            if ($ing) {
                if ($ing['ABV'] !== null && $ing['ABV'] !== '') {
                    $abv_num = floatval($ing['ABV']);
                }
                $size_oz = isset($ing['Size_oz']) ? floatval($ing['Size_oz']) : 0.0;
                $cost_val = isset($ing['Cost']) ? floatval($ing['Cost']) : null;
                if ($cost_val !== null && $size_oz > 0) {
                    $cost_num = ($cost_val / $size_oz) * $volume_oz;
                }
            }

            $parsed[] = [
                'name'       => $name,
                'quantity'   => $display_volume,
                'volume_oz'  => $volume_oz,
                'abv_num'    => $abv_num,   // null = blank
                'cost_num'   => $cost_num,  // null = blank
            ];
            $total_volume += $volume_oz;
        }

        // Second pass: percentages and display formatting
        $total_cost = 0.0;
        $total_weighted_abv = 0.0; // this becomes the column total for both ABV and % ABV

        foreach ($parsed as &$ing) {
            $vol_percent = $total_volume > 0 ? ($ing['volume_oz'] / $total_volume) * 100 : 0.0;
            $ing['vol_percent'] = sprintf('%.1f%%', $vol_percent);

            // % ABV = ABV × (% Vol / 100)   → contribution to overall recipe ABV
            if ($ing['abv_num'] !== null) {
                $contrib = $ing['abv_num'] * ($vol_percent / 100.0); // still a fraction
                $total_weighted_abv += $contrib * 100;               // accumulate as percentage points
                $ing['abv']         = sprintf('%.1f%%', $ing['abv_num'] * 100);
                $ing['abv_percent'] = sprintf('%.1f%%', $contrib * 100);
            } else {
                $ing['abv']         = '';
                $ing['abv_percent'] = '';
            }

            if ($ing['cost_num'] !== null) {
                $total_cost += $ing['cost_num'];
                $ing['cost'] = sprintf('$%.2f', $ing['cost_num']);
            } else {
                $ing['cost'] = '';
            }
        }
        unset($ing);

        // % Cost (only for rows that have a cost)
        foreach ($parsed as &$ing) {
            if ($ing['cost_num'] !== null && $total_cost > 0) {
                $ing['cost_percent'] = sprintf('%.1f%%', ($ing['cost_num'] / $total_cost) * 100);
            } else {
                $ing['cost_percent'] = '';
            }
        }
        unset($ing);

        $recipe['parsed_ingredients'] = $parsed;
        $recipe['totals'] = [
            'volume_oz'    => sprintf('%.2f', $total_volume),
            'vol_percent'  => '100%',
            'abv'          => sprintf('%.1f%%', $total_weighted_abv),
            'abv_percent'  => sprintf('%.1f%%', $total_weighted_abv),
            'cost'         => sprintf('$%.2f', $total_cost),
            'cost_percent' => '100%',
        ];

        // Equiv # of Drinks (NIH standard drink = 1.5 oz of 40% ABV = 0.6 oz pure alcohol)
        // This is the *original* (unscaled) value. Front-end will multiply by scale factor.
        $pure_alcohol_oz = $total_volume * ($total_weighted_abv / 100.0);
        $equiv_drinks = $pure_alcohol_oz / 0.6;
        $recipe['equiv_drinks'] = sprintf('%.2f', $equiv_drinks);
    }
    return $recipe;

}

function getRatingHistory($conn, $name, $source, $user) {
    if (!$name || !$source) return [];
    $stmt = $conn->prepare("SELECT ID FROM recipes WHERE Name = :name AND Source = :source");
    $stmt->execute([':name' => $name, ':source' => $source]);
    $recipe = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$recipe) return [];
    $recipe_id = $recipe['ID'];

    if ($user !== 'All') {
        $sql = "SELECT last_date, stars_out_of_3
                FROM user_ratings
                WHERE recipe_id = :recipe_id
                  AND username = :username
                  AND stars_out_of_3 IS NOT NULL
                  AND stars_out_of_3 <> 'TBD'
                ORDER BY last_date ASC";
        $stmt = $conn->prepare($sql);
        $stmt->execute([':recipe_id' => $recipe_id, ':username' => $user]);
    } else {
        $sql = "SELECT ur.last_date, ur.stars_out_of_3, ur.username
                FROM user_ratings ur
                INNER JOIN users u ON u.id = ur.user_id
                    AND COALESCE(u.do_not_show_username, 0) = 0
                WHERE ur.recipe_id = :recipe_id
                  AND ur.stars_out_of_3 IS NOT NULL
                  AND ur.stars_out_of_3 <> 'TBD'
                ORDER BY ur.last_date ASC, ur.username ASC";
        $stmt = $conn->prepare($sql);
        $stmt->execute([':recipe_id' => $recipe_id]);
    }
    return $stmt->fetchAll(PDO::FETCH_ASSOC);
}

function saveRating($conn, $name, $source, $stars, $last_date, $user_id, $username) {
    if (!$name || !$source || !$stars || !$last_date || !$user_id || !$username) {
        return ['success' => false, 'error' => 'Missing parameters'];
    }
    $sql = "SELECT ID, Name, Source FROM recipes WHERE Name = :name AND Source = :source";
    $stmt = $conn->prepare($sql);
    $stmt->bindValue(':name', $name);
    $stmt->bindValue(':source', $source);
    $stmt->execute();
    $recipe = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$recipe) return ['success' => false, 'error' => 'Recipe not found'];
    $recipe_id = $recipe['ID'];

    $sql = "INSERT INTO user_ratings (recipe_id, name, source, username, user_id, stars_out_of_3, last_date)
            VALUES (:recipe_id, :name, :source, :username, :user_id, :stars, :last_date)
            ON DUPLICATE KEY UPDATE 
                stars_out_of_3 = VALUES(stars_out_of_3),
                user_id = VALUES(user_id)";
    $stmt = $conn->prepare($sql);
    $stmt->bindValue(':recipe_id', $recipe_id);
    $stmt->bindValue(':name', $recipe['Name']);
    $stmt->bindValue(':source', $recipe['Source']);
    $stmt->bindValue(':username', $username);
    $stmt->bindValue(':user_id', $user_id, PDO::PARAM_INT);
    $stmt->bindValue(':stars', $stars);
    $stmt->bindValue(':last_date', date('Y-m-d', strtotime($last_date)));
    $stmt->execute();
    return ['success' => true];
}

function getUnitConversions($conn) {
    $sql = "SELECT unit_name, ounces FROM unit_conversions";
    $stmt = $conn->prepare($sql);
    $stmt->execute();
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
    $conv = [];
    foreach ($rows as $r) {
        $conv[strtolower($r['unit_name'])] = floatval($r['ounces']);
    }
    return $conv;
}

function updateUserProfile($conn, $user_id, $new_username, $do_not_show_username) {
    if (!$user_id || $new_username === '') {
        return ['success' => false, 'error' => 'Missing parameters'];
    }
    if (strlen($new_username) > 50) {
        return ['success' => false, 'error' => 'Display name cannot be longer than 50 characters'];
    }

    // Check for duplicate name in users table (exclude current user)
    $stmt = $conn->prepare("SELECT id FROM users WHERE name = ? AND id != ?");
    $stmt->execute([$new_username, $user_id]);
    if ($stmt->fetch()) {
        return ['success' => false, 'error' => 'That username is already taken. Please choose another username.'];
    }

    // Update users table
    $stmt = $conn->prepare("UPDATE users SET name = ?, do_not_show_username = ? WHERE id = ?");
    $stmt->execute([$new_username, $do_not_show_username, $user_id]);

    // Update all existing ratings for this user
    $stmt = $conn->prepare("UPDATE user_ratings SET username = ? WHERE user_id = ?");
    $stmt->execute([$new_username, $user_id]);

    // Update the PHP session so a page refresh keeps the new name
    if (session_status() === PHP_SESSION_NONE) {
        session_start();
    }
    $_SESSION['user_name'] = $new_username;

    // Return the updated list of usernames for the dropdown
    $stmt = $conn->prepare("SELECT DISTINCT username FROM user_ratings ORDER BY username ASC");
    $stmt->execute();
    $usernames = $stmt->fetchAll(PDO::FETCH_COLUMN, 0);

    return [
        'success' => true,
        'new_username' => $new_username,
        'do_not_show_username' => $do_not_show_username,
        'usernames' => $usernames
    ];
}

function allowedDefaultTerms() {
    return array_merge(['All'], array_keys(getFilters()));
}

function sanitizeSearchPayload($payload, $include_recipe) {
    if (!is_array($payload)) {
        return null;
    }

    $allowed_terms = allowedDefaultTerms();
    $allowed_ops = ['=', '<>', '>=', '<'];
    $allowed_units = ['oz', 'ml', 'l', 'p', 'g'];
    $allowed_orders = ['Recipe', 'Vol Asc', 'Vol Desc', 'Cost Asc', 'Cost Desc', 'Price Asc', 'Price Desc', 'Alpha Asc', 'Alpha Desc'];

    $filters = [];
    $raw_filters = $payload['filters'] ?? [];
    if (is_array($raw_filters)) {
        foreach ($raw_filters as $filter) {
            if (!is_array($filter)) {
                continue;
            }
            $term = (string)($filter['term'] ?? '');
            $operator = (string)($filter['operator'] ?? '=');
            $value = trim((string)($filter['value'] ?? ''));
            $logic = strtoupper((string)($filter['logic'] ?? 'AND'));
            if (!in_array($term, $allowed_terms, true)) {
                continue;
            }
            if (!in_array($operator, $allowed_ops, true)) {
                $operator = '=';
            }
            if ($value === '' || strlen($value) > 255) {
                continue;
            }
            if ($logic !== 'OR') {
                $logic = 'AND';
            }
            $row = [
                'term' => $term,
                'operator' => $operator,
                'value' => $value,
            ];
            if (count($filters) > 0) {
                $row['logic'] = $logic;
            }
            $filters[] = $row;
            if (count($filters) >= 20) {
                break;
            }
        }
    }

    $user = trim((string)($payload['user'] ?? 'All'));
    if ($user === '' || strlen($user) > 50) {
        $user = 'All';
    }

    $scale = isset($payload['scale']) ? floatval($payload['scale']) : 1;
    if ($scale <= 0 || $scale > 1000) {
        $scale = 1;
    }

    $unit = (string)($payload['volume_unit'] ?? 'oz');
    if (!in_array($unit, $allowed_units, true)) {
        $unit = 'oz';
    }

    $order = (string)($payload['ingredients_order'] ?? 'Recipe');
    if (!in_array($order, $allowed_orders, true)) {
        $order = 'Recipe';
    }

    $clean = [
        'filters' => $filters,
        'user' => $user,
        'scale' => $scale,
        'volume_unit' => $unit,
        'ingredients_order' => $order,
    ];

    if ($include_recipe) {
        $name = trim((string)($payload['name'] ?? ''));
        $source = trim((string)($payload['source'] ?? ''));
        if (strlen($name) > 255) {
            $name = '';
        }
        if (strlen($source) > 255) {
            $source = '';
        }
        $clean['name'] = $name;
        $clean['source'] = $source;
    }

    return $clean;
}

function saveUserDefaults($conn, $user_id, $payload) {
    if (!$user_id) {
        return ['success' => false, 'error' => 'You must be logged in to save defaults.'];
    }
    $clean = sanitizeSearchPayload($payload, false);
    if ($clean === null) {
        return ['success' => false, 'error' => 'Invalid defaults payload.'];
    }
    $json = json_encode($clean, JSON_UNESCAPED_UNICODE);
    $stmt = $conn->prepare("UPDATE users SET default_filters = ? WHERE id = ?");
    $stmt->execute([$json, $user_id]);
    return ['success' => true, 'defaults' => $clean];
}

function clearUserDefaults($conn, $user_id) {
    if (!$user_id) {
        return ['success' => false, 'error' => 'You must be logged in to clear defaults.'];
    }
    $stmt = $conn->prepare("UPDATE users SET default_filters = NULL WHERE id = ?");
    $stmt->execute([$user_id]);
    return ['success' => true, 'defaults' => null];
}

function saveLastSearch($conn, $user_id, $payload) {
    if (!$user_id) {
        return ['success' => false, 'error' => 'You must be logged in to save the last search.'];
    }
    $clean = sanitizeSearchPayload($payload, true);
    if ($clean === null) {
        return ['success' => false, 'error' => 'Invalid last search payload.'];
    }
    $json = json_encode($clean, JSON_UNESCAPED_UNICODE);
    $stmt = $conn->prepare("UPDATE users SET last_search = ? WHERE id = ?");
    $stmt->execute([$json, $user_id]);
    return ['success' => true, 'last_search' => $clean];
}

function setUseLastSearch($conn, $user_id, $enabled) {
    if (!$user_id) {
        return ['success' => false, 'error' => 'You must be logged in.'];
    }
    $flag = $enabled ? 1 : 0;
    $stmt = $conn->prepare("UPDATE users SET use_last_search = ? WHERE id = ?");
    $stmt->execute([$flag, $user_id]);
    return ['success' => true, 'use_last_search' => $flag];
}

?>
