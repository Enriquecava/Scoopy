class DashboardController < ApplicationController
  before_action :authenticate_user!

  def recent_price_drops
    price_drops = RecentPriceDropsQuery.call.map do |row|
      {
        product_id: row.fetch("product_id"),
        product_name: row.fetch("product_name"),
        brand_name: row["brand_name"],
        category_name: row["category_name"],
        provider_name: row.fetch("provider_name"),
        previous_price: row.fetch("previous_price").to_f,
        current_price: row.fetch("current_price").to_f,
        currency: row.fetch("currency"),
        changed_at: row.fetch("changed_at").iso8601,
        drop_percent: row.fetch("drop_percent").to_f
      }
    end

    render json: { price_drops: price_drops }
  end
end
