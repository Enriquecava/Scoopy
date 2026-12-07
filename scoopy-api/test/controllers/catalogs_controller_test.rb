require "test_helper"

class CatalogsControllerTest < ActionDispatch::IntegrationTest
  setup do
    @user = User.create!(email: "catalogs.user.#{SecureRandom.uuid}@example.com", password: "123456")
    post user_session_url, params: { user: { email: @user.email, password: "123456" } }, as: :json
    @auth_headers = { "Authorization" => "Bearer #{response.parsed_body.fetch("token")}" }
  end

  test "category index includes product counts" do
    category = Category.create!(name: "Products count category")
    Product.create!(name: "Counted product", category: category)

    get categories_url, headers: @auth_headers, as: :json

    assert_response :success
    payload = response.parsed_body.find { |item| item.fetch("id") == category.id }
    assert_equal 1, payload.fetch("product_count")
  end
end
