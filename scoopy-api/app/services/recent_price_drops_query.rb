class RecentPriceDropsQuery
  LIMIT = 3

  SQL = <<~SQL.freeze
    WITH observations AS (
      SELECT
        price_histories.id,
        price_histories.product_id,
        price_histories.provider_id,
        price_histories.providers_product_id,
        price_histories.product_presentation_id,
        price_histories.price,
        price_histories.currency,
        price_histories.created_at,
        LAG(price_histories.price) OVER (
          PARTITION BY
            price_histories.product_id,
            COALESCE(price_histories.providers_product_id, -price_histories.provider_id),
            price_histories.product_presentation_id,
            price_histories.currency
          ORDER BY price_histories.created_at ASC, price_histories.id ASC
        ) AS previous_price
      FROM price_histories
    ),
    latest_listing_changes AS (
      SELECT
        observations.*,
        ROW_NUMBER() OVER (
          PARTITION BY
            observations.product_id,
            COALESCE(observations.providers_product_id, -observations.provider_id),
            observations.product_presentation_id,
            observations.currency
          ORDER BY observations.created_at DESC, observations.id DESC
        ) AS listing_position
      FROM observations
      WHERE observations.previous_price IS NOT NULL
        AND observations.previous_price <> observations.price
    ),
    drops AS (
      SELECT
        latest_listing_changes.*,
        ROW_NUMBER() OVER (
          PARTITION BY latest_listing_changes.product_id
          ORDER BY latest_listing_changes.created_at DESC, latest_listing_changes.id DESC
        ) AS product_position
      FROM latest_listing_changes
      WHERE latest_listing_changes.listing_position = 1
        AND latest_listing_changes.previous_price > 0
        AND latest_listing_changes.previous_price > latest_listing_changes.price
    )
    SELECT
      drops.product_id,
      products.name AS product_name,
      brands.name AS brand_name,
      categories.name AS category_name,
      providers.name AS provider_name,
      drops.previous_price,
      drops.price AS current_price,
      drops.currency,
      drops.created_at AS changed_at,
      ((drops.previous_price - drops.price) * 100.0 / drops.previous_price)::float8 AS drop_percent
    FROM drops
    INNER JOIN products ON products.id = drops.product_id
    LEFT JOIN brands ON brands.id = products.brand_id
    LEFT JOIN categories ON categories.id = products.category_id
    INNER JOIN providers ON providers.id = drops.provider_id
    WHERE drops.product_position = 1
    ORDER BY drops.created_at DESC, drops.id DESC
    LIMIT #{LIMIT}
  SQL

  def self.call
    ActiveRecord::Base.connection.exec_query(SQL).to_a
  end
end
